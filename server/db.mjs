import {AsyncLocalStorage} from 'node:async_hooks';
import {mkdirSync, readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');

// DATABASE_URL selects a real PostgreSQL server. Without it (local development and tests)
// the same SQL runs on PGlite, an in-process PostgreSQL. DATABASE_PATH=:memory: forces a throwaway one.
const inMemory=process.env.DATABASE_PATH===':memory:';
const url=inMemory?undefined:process.env.DATABASE_URL;
if(!url&&process.env.RAILWAY_ENVIRONMENT)throw new Error('DATABASE_URL must be set for a deployment.');
const scope=new AsyncLocalStorage();
let pool,lite;
if(url){
 const {default:pg}=await import('pg');
 pg.types.setTypeParser(20,Number);pg.types.setTypeParser(1700,Number);
 pool=new pg.Pool({connectionString:url,max:Number(process.env.DATABASE_POOL_SIZE)||10});
 pool.on('error',error=>console.error('Idle database connection failed:',error.message));
}else{
 const {PGlite}=await import('@electric-sql/pglite');
 const dir=inMemory?undefined:process.env.PGLITE_DIR||path.join(root,'.data','pg');
 if(dir)mkdirSync(path.dirname(path.resolve(dir)),{recursive:true});
 lite=new PGlite(dir,{parsers:{20:Number,1700:Number}});
}

const numbered=sql=>{let n=0;return sql.replace(/\?/g,()=>`$${++n}`)};
async function query(sql,params=[]){
 const client=scope.getStore()??pool??lite;
 const result=await client.query(numbered(sql),params.map(value=>value===undefined?null:value));
 return {rows:result.rows,changes:result.rowCount??result.affectedRows??0};
}

export const db={
 prepare:sql=>({
  get:async(...params)=>(await query(sql,params)).rows[0],
  all:async(...params)=>(await query(sql,params)).rows,
  run:async(...params)=>({changes:(await query(sql,params)).changes})
 }),
 /** Run several statements without parameters. */
 exec:async sql=>{const client=scope.getStore();if(client)await (client.exec?client.exec(sql):client.query(sql));else if(pool)await pool.query(sql);else await lite.exec(sql)},
 /**
  * Run fn in one transaction on one connection. Transactions sharing a lock key run one at a time,
  * across server instances too, so a user's cart and previews cannot race.
  */
 async transaction(key,fn){
  if(scope.getStore())return fn();
  const locked=async client=>scope.run(client,async()=>{await query('SELECT pg_advisory_xact_lock(hashtext(?))',[key]);return fn()});
  if(lite)return lite.transaction(locked);
  const client=await pool.connect();
  try{await client.query('BEGIN');const result=await locked(client);await client.query('COMMIT');return result}
  catch(error){await client.query('ROLLBACK').catch(()=>{});throw error}
  finally{client.release()}
 },
 close:async()=>{if(pool)await pool.end();else await lite.close()}
};

/** Create missing tables once, even when several instances start together. */
export const migrate=sql=>db.transaction('schema',()=>db.exec(sql));
export async function initDb(){await migrate(`
CREATE TABLE IF NOT EXISTS users(id TEXT COLLATE "C" PRIMARY KEY,name TEXT COLLATE "C" NOT NULL,email TEXT UNIQUE,password_hash TEXT,city TEXT NOT NULL,diet TEXT NOT NULL,allergens TEXT NOT NULL,budget INTEGER NOT NULL,address TEXT,lat DOUBLE PRECISION,lng DOUBLE PRECISION,version INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,created_at BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS restaurants(id TEXT COLLATE "C" PRIMARY KEY,name TEXT COLLATE "C" NOT NULL,city TEXT NOT NULL,cuisine TEXT NOT NULL,description TEXT NOT NULL,lat DOUBLE PRECISION,lng DOUBLE PRECISION,rating DOUBLE PRECISION NOT NULL,open_hours TEXT,is_open INTEGER NOT NULL,price_band INTEGER);
CREATE TABLE IF NOT EXISTS dishes(id TEXT COLLATE "C" PRIMARY KEY,restaurant_id TEXT NOT NULL REFERENCES restaurants(id),name TEXT COLLATE "C" NOT NULL,veg_type TEXT NOT NULL,jain_friendly INTEGER NOT NULL,spice_level INTEGER NOT NULL,allergens TEXT,price INTEGER NOT NULL,prep_minutes INTEGER NOT NULL,rating DOUBLE PRECISION NOT NULL);
CREATE TABLE IF NOT EXISTS cart_items(user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,dish_id TEXT NOT NULL REFERENCES dishes(id),quantity INTEGER NOT NULL CHECK(quantity>0),PRIMARY KEY(user_id,dish_id));
CREATE TABLE IF NOT EXISTS mcp_order_budgets(user_id TEXT COLLATE "C" PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,max_total DOUBLE PRECISION NOT NULL CHECK(max_total>=0));
CREATE TABLE IF NOT EXISTS mcp_restrictions(user_id TEXT COLLATE "C" PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,excluded_allergens TEXT NOT NULL,diet TEXT,updated_at BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS mcp_high_value_asks(confirmation_id TEXT COLLATE "C" PRIMARY KEY);
CREATE TABLE IF NOT EXISTS previews(id TEXT COLLATE "C" PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,cart_signature TEXT NOT NULL,profile_version INTEGER NOT NULL,expires_at BIGINT NOT NULL,used_at BIGINT,snapshot TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS orders(id TEXT COLLATE "C" PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,restaurant_id TEXT NOT NULL REFERENCES restaurants(id),created_at BIGINT NOT NULL,status TEXT NOT NULL,cancelled_at BIGINT,snapshot TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_restaurants_city_open ON restaurants(city,is_open);CREATE INDEX IF NOT EXISTS idx_dishes_restaurant ON dishes(restaurant_id);CREATE INDEX IF NOT EXISTS idx_dishes_diet_price ON dishes(veg_type,jain_friendly,price);CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id,created_at DESC);CREATE INDEX IF NOT EXISTS idx_previews_user ON previews(user_id);
`)}
const finite=n=>typeof n==='number'&&Number.isFinite(n);
const nonempty=s=>typeof s==='string'&&s.trim().length>0;
export async function importDataset(dir=path.join(root,'dataset','twiggy_genie_v1')){
 const restaurants=JSON.parse(readFileSync(path.join(dir,'restaurants.json'),'utf8')),dishes=JSON.parse(readFileSync(path.join(dir,'dishes.json'),'utf8'));
 if(!Array.isArray(restaurants)||!Array.isArray(dishes))throw new Error('Dataset files must contain arrays');
 const result={restaurants:{imported:0,skipped:0},dishes:{imported:0,skipped:0},errors:[]};const ids=new Set(),dishIds=new Set();
 const restaurantRows=[],dishRows=[];
  for(const r of restaurants){if(!r||!nonempty(r.id)||ids.has(r.id)||![r.name,r.city,r.cuisine,r.description,r.open_hours].every(nonempty)||!finite(r.lat)||Math.abs(r.lat)>90||!finite(r.lng)||Math.abs(r.lng)>180||!finite(r.rating)||r.rating<0||r.rating>5||typeof r.is_open!=='boolean'||!Number.isInteger(r.price_band)){result.restaurants.skipped++;result.errors.push(`Invalid or duplicate restaurant ${r?.id??'(missing ID)'}`);continue}ids.add(r.id);restaurantRows.push([r.id,r.name,r.city,r.cuisine,r.description,r.lat,r.lng,r.rating,r.open_hours,Number(r.is_open),r.price_band]);result.restaurants.imported++}
  for(const d of dishes){if(!d||!nonempty(d.id)||dishIds.has(d.id)||!ids.has(d.restaurant_id)||!nonempty(d.name)||!['veg','egg','nonveg'].includes(d.veg_type)||typeof d.jain_friendly!=='boolean'||!Number.isInteger(d.spice_level)||d.spice_level<0||d.spice_level>5||!Array.isArray(d.allergens)||!d.allergens.every(nonempty)||!Number.isInteger(d.price)||d.price<0||!Number.isInteger(d.prep_minutes)||d.prep_minutes<0||!finite(d.rating)||d.rating<0||d.rating>5){result.dishes.skipped++;result.errors.push(`Invalid or duplicate dish ${d?.id??'(missing ID)'}`);continue}dishIds.add(d.id);dishRows.push([d.id,d.restaurant_id,d.name,d.veg_type,Number(d.jain_friendly),d.spice_level,JSON.stringify(d.allergens),d.price,d.prep_minutes,d.rating]);result.dishes.imported++}
 await db.transaction('seed',async()=>{
  await upsert('restaurants',['id','name','city','cuisine','description','lat','lng','rating','open_hours','is_open','price_band'],restaurantRows);
  await upsert('dishes',['id','restaurant_id','name','veg_type','jain_friendly','spice_level','allergens','price','prep_minutes','rating'],dishRows);
 });
 return result;
}
// Many rows per statement keeps seeding to a few round trips on a remote database.
async function upsert(table,columns,rows){
 const updates=columns.slice(1).map(column=>`${column}=excluded.${column}`).join(',');
 for(let start=0;start<rows.length;start+=500){
  const chunk=rows.slice(start,start+500),placeholders=chunk.map(()=>`(${columns.map(()=>'?').join(',')})`).join(',');
  await db.prepare(`INSERT INTO ${table}(${columns.join(',')}) VALUES ${placeholders} ON CONFLICT(id) DO UPDATE SET ${updates}`).run(...chunk.flat());
 }
}
await initDb();
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){console.log(JSON.stringify(await importDataset(process.argv[2]||undefined),null,2));await db.close()}
