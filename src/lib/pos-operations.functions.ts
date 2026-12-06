import { assertPosAccess, assertPosDiscount } from "./pos-access";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { posEnabled } from "./pos-register";
import { posLinesSchema, posDiscountSchema } from "./pos-register.functions";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function guard(db: any, userId: string, restaurantId: string, managerOnly = false) {
  const manager = await assertPosAccess(db, userId, restaurantId, managerOnly);
  const { supabaseAdmin: admin } = await import("@/integrations/supabase/client.server");
  const { data: r } = await admin.from("restaurants").select("config,enabled_features").eq("id",restaurantId).single();
  if (!posEnabled(r)) throw new Error("Caisse non activée.");
  return { admin, manager };
}
const rid = z.object({ restaurantId: z.string().uuid() });
export type CorrectionPayload = { label: string; number: number; originalNumber: number | null; at: string; reason: string; total: number; vat: { rate: number | string; ht: number; vat: number; ttc: number }[]; payments: { method: string; amount: number }[]; gtPerpetual: number; software: string };
/** Training mode: never creates an order, receipt number, GT or payment; only a JET trace marked training. */
export const logPosTraining = createServerFn({ method:"POST" }).middleware([requireSupabaseAuth]).inputValidator((d: unknown) => rid.extend({ kind: z.enum(["training_start","training_end","training_sale"]), ref: z.string().max(20).optional(), total: z.number().min(0).max(100000).optional(), lines: z.number().int().min(0).max(500).optional() }).parse(d)).handler(async ({data,context}) => {
 const { admin } = await guard(context.supabase,context.userId,data.restaurantId);
 const { error } = await admin.rpc("pos_append_jet",{_restaurant:data.restaurantId,_type:data.kind,_actor:context.userId,_details:{training:true,ref:data.ref??null,total:data.total??null,lines:data.lines??null}});
 if (error) throw new Error("Journalisation du mode formation impossible."); return { ok: true };
});
/** JET trace of each user opening the register (once per tab session); any POS user. */
export const logPosAccess = createServerFn({ method:"POST" }).middleware([requireSupabaseAuth]).inputValidator((d: unknown) => rid.extend({ device: z.string().max(200).optional() }).parse(d)).handler(async ({data,context}) => {
 const { admin, manager } = await guard(context.supabase,context.userId,data.restaurantId);
 const { error } = await admin.rpc("pos_append_jet",{_restaurant:data.restaurantId,_type:"user_login",_actor:context.userId,_details:{role:manager?"manager":"cashier",device:data.device??null}});
 if (error) throw new Error("Journalisation de la connexion impossible."); return { ok: true };
});
export const getParkedCarts = createServerFn({ method:"POST" }).middleware([requireSupabaseAuth]).inputValidator((d: unknown) => rid.parse(d)).handler(async ({data,context}) => {
  const { admin, manager } = await guard(context.supabase,context.userId,data.restaurantId);
  let query = admin.from("pos_parked_carts").select("*").eq("restaurant_id",data.restaurantId).is("recalled_at",null).order("created_at").limit(100);
  if (!manager) query = query.eq("created_by", context.userId);
  const {data: rows,error} = await query;
  if(error) throw new Error("Paniers indisponibles."); return rows ?? [];
});
export const parkPosCart = createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator((d:unknown)=>rid.extend({requestId:z.string().uuid(),label:z.string().trim().min(1).max(60),draft:z.object({mode:z.enum(["pickup","dine_in"]),lines:posLinesSchema,discount:posDiscountSchema.nullable()})}).parse(d)).handler(async({data,context})=>{
 const { admin }=await guard(context.supabase,context.userId,data.restaurantId);
 const { data: agency, error: agencyError } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
 if (agencyError) throw new Error("Vérification des droits impossible.");
 assertPosDiscount(agency === true, data.draft.discount);
 const {data:s}=await admin.from("pos_sessions").select("id").eq("restaurant_id",data.restaurantId).is("closed_at",null).single();
 if(!s) throw new Error("Caisse fermée.");
 const {error}=await admin.from("pos_parked_carts").insert({restaurant_id:data.restaurantId,session_id:s.id,label:data.label,draft:data.draft as never,created_by:context.userId,request_id:data.requestId});
 if(error && error.code!=="23505") throw new Error("Mise en attente impossible."); return {ok:true};
});
export const recallPosCart = createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator((d:unknown)=>rid.extend({id:z.string().uuid()}).parse(d)).handler(async({data,context})=>{
 const { admin, manager }=await guard(context.supabase,context.userId,data.restaurantId);
 let query=admin.from("pos_parked_carts").update({recalled_at:new Date().toISOString()}).eq("restaurant_id",data.restaurantId).eq("id",data.id).is("recalled_at",null).select("draft");
 if (!manager) query = query.eq("created_by", context.userId);
 const {data:row,error}=await query.single();
 if(error || !row) throw new Error("Panier déjà repris."); return row.draft;
});
export const addPosCashMovement = createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator((d:unknown)=>rid.extend({requestId:z.string().uuid(),kind:z.enum(["in","out"]),amount:z.number().positive().max(100000),reason:z.string().trim().min(3).max(200)}).parse(d)).handler(async({data,context})=>{
 const { admin }=await guard(context.supabase,context.userId,data.restaurantId,true);
 const {data:s}=await admin.from("pos_sessions").select("id").eq("restaurant_id",data.restaurantId).is("closed_at",null).single();
 if(!s) throw new Error("Caisse fermée.");
 const {error}=await admin.from("pos_cash_events").insert({restaurant_id:data.restaurantId,session_id:s.id,kind:data.kind,amount:Math.round(data.amount*100)/100,reason:data.reason,created_by:context.userId,request_id:data.requestId});
 if(error && error.code!=="23505") throw new Error("Mouvement impossible."); return {ok:true};
});
export const voidPosSale = createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator((d:unknown)=>rid.extend({orderId:z.string().uuid(),requestId:z.string().uuid(),reason:z.string().trim().min(3).max(200)}).parse(d)).handler(async({data,context})=>{
 const { admin }=await guard(context.supabase,context.userId,data.restaurantId,true);
 const {error}=await admin.rpc("void_pos_sale",{_restaurant_id:data.restaurantId,_order_id:data.orderId,_user_id:context.userId,_reason:data.reason,_request_id:data.requestId});
 if(error) throw new Error("Annulation impossible : vente introuvable ou caisse déjà clôturée.");
 const {data:c}=await admin.from("pos_fiscal_corrections").select("payload_text,hash").eq("order_id",data.orderId).maybeSingle();
 return {ok:true,correction:c?{...(JSON.parse(c.payload_text) as CorrectionPayload),hash:c.hash as string}:null};
});