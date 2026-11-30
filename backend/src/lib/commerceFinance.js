const {sql} = require('../config/db');
const {optionalMoney, unitCost, parse, invalid} = require('./productCommerce');
function sanitizeFinanceConfig(input = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) invalid('Configuración de comisiones inválida.');
  const raw = input.flow_percent;
  const percent = raw === '' || raw === undefined || raw === null ? null : Number(raw);
  if (percent !== null && (!['number','string'].includes(typeof raw) || !String(raw).trim() || !Number.isFinite(percent) || percent < 0 || percent > 100 || Math.abs(percent * 100 - Math.round(percent * 100)) > 0.000001)) invalid('La comisión porcentual debe estar entre 0 y 100, con hasta dos decimales.');
  return {flow_percent: percent, flow_fixed_clp: optionalMoney(input.flow_fixed_clp)};
}
function estimateFee(method, total, config) {
  if (method === 'flow') return config.flow_percent === null || config.flow_fixed_clp === null ? null : Math.round(total * config.flow_percent / 100) + config.flow_fixed_clp;
  return ['bank_transfer','cash','efectivo','transferencia'].includes(method) ? 0 : null;
}
function costSnapshot(items, method, total, config) {
  const rows = items.map(item => ({producto_id:item.producto_id, variant:item.tono_seleccionado || '', quantity:Number(item.cantidad), unit_cost_clp:unitCost(item,item.tono_seleccionado || '')}));
  const missing = rows.filter(item => item.unit_cost_clp === null).length;
  return {cost_total_clp:missing ? null : rows.reduce((sum,item)=>sum+item.quantity*item.unit_cost_clp,0),missing_costs:missing,fee_clp:estimateFee(method,total,config),items:rows};
}
async function readFinanceConfig(pool) {
  const row=(await pool.request().query('SELECT config_json FROM commerce_finance_config WHERE id=1')).recordset[0];
  return sanitizeFinanceConfig(parse(row?.config_json));
}
async function captureOrderFinance(transaction, pedidoId) {
  const result=await new sql.Request(transaction).input('id',sql.Int,pedidoId).query(`
    SELECT p.metodo_pago,p.total_clp,i.producto_id,i.tono_seleccionado,i.cantidad,pr.costs_json
    FROM pedidos p JOIN pedido_items i ON i.pedido_id=p.id JOIN productos pr ON pr.id=i.producto_id WHERE p.id=@id;
    SELECT config_json FROM commerce_finance_config WHERE id=1;
  `);
  const items=result.recordsets[0];
  if (!items.length) throw new Error('Cannot snapshot an empty order');
  const config=sanitizeFinanceConfig(parse(result.recordsets[1][0]?.config_json));
  const snapshot=costSnapshot(items,items[0].metodo_pago,Number(items[0].total_clp),config);
  await new sql.Request(transaction).input('id',sql.Int,pedidoId).input('cost',sql.BigInt,snapshot.cost_total_clp).input('missing',sql.Int,snapshot.missing_costs)
    .input('fee',sql.BigInt,snapshot.fee_clp).input('items',sql.NVarChar(sql.MAX),JSON.stringify(snapshot.items)).input('config',sql.NVarChar(sql.MAX),JSON.stringify(config))
    .query('INSERT INTO order_financials(pedido_id,cost_total_clp,missing_costs,fee_clp,items_json,fee_config_json) VALUES(@id,@cost,@missing,@fee,@items,@config)');
}
function summarizeFinance(orders) {
  const rows=orders.map(order=>{
    const revenue=Number(order.subtotal_pagado_clp ?? Math.max(0,Number(order.subtotal_clp)-Number(order.descuento_clp || 0)));
    const complete=order.cost_total_clp!==null && order.cost_total_clp!==undefined && order.fee_clp!==null && order.fee_clp!==undefined;
    const margin=complete ? revenue-Number(order.cost_total_clp)-Number(order.fee_clp) : null;
    return {...order,product_revenue_clp:revenue,contribution_clp:margin,margin_percent:margin!==null && revenue>0 ? Math.round(margin/revenue*10000)/100 : null};
  });
  const known=rows.filter(row=>row.contribution_clp!==null);
  return {summary:{orders:rows.length,complete_orders:known.length,incomplete_orders:rows.length-known.length,
    sales_clp:rows.reduce((sum,row)=>sum+Number(row.total_clp),0),product_revenue_clp:rows.reduce((sum,row)=>sum+row.product_revenue_clp,0),
    estimated_contribution_clp:known.length ? known.reduce((sum,row)=>sum+row.contribution_clp,0) : null,
    cost_clp:known.reduce((sum,row)=>sum+Number(row.cost_total_clp),0),fees_clp:known.reduce((sum,row)=>sum+Number(row.fee_clp),0)},rows};
}
module.exports={sanitizeFinanceConfig,estimateFee,costSnapshot,readFinanceConfig,captureOrderFinance,summarizeFinance};
