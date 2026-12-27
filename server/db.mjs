import {DatabaseSync} from 'node:sqlite';
import {mkdirSync, readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const dbPath=process.env.DATABASE_PATH || path.join(root,'.data','twiggy.db');
if(dbPath!==':memory:') mkdirSync(path.dirname(path.resolve(dbPath)),{recursive:true});
export const db=new DatabaseSync(dbPath);
db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
export function initDb(){db.exec(`
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,name TEXT NOT NULL,email TEXT UNIQUE,password_hash TEXT,city TEXT NOT NULL,diet TEXT NOT NULL,allergens TEXT NOT NULL,budget INTEGER NOT NULL,address TEXT,lat REAL,lng REAL,version INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS restaurants(id TEXT PRIMARY KEY,name TEXT NOT NULL,city TEXT NOT NULL,cuisine TEXT NOT NULL,description TEXT NOT NULL,lat REAL,lng REAL,rating REAL NOT NULL,open_hours TEXT,is_open INTEGER NOT NULL,price_band INTEGER);
CREATE TABLE IF NOT EXISTS dishes(id TEXT PRIMARY KEY,restaurant_id TEXT NOT NULL REFERENCES restaurants(id),name TEXT NOT NULL,veg_type TEXT NOT NULL,jain_friendly INTEGER NOT NULL,spice_level INTEGER NOT NULL,allergens TEXT,price INTEGER NOT NULL,prep_minutes INTEGER NOT NULL,rating REAL NOT NULL);
CREATE TABLE IF NOT EXISTS cart_items(user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,dish_id TEXT NOT NULL REFERENCES dishes(id),quantity INTEGER NOT NULL CHECK(quantity>0),PRIMARY KEY(user_id,dish_id));
CREATE TABLE IF NOT EXISTS mcp_order_budgets(user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,max_total REAL NOT NULL CHECK(max_total>=0));
CREATE TABLE IF NOT EXISTS mcp_restrictions(user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,excluded_allergens TEXT NOT NULL,diet TEXT,updated_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS mcp_high_value_asks(confirmation_id TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS previews(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,cart_signature TEXT NOT NULL,profile_version INTEGER NOT NULL,expires_at INTEGER NOT NULL,used_at INTEGER,snapshot TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,restaurant_id TEXT NOT NULL REFERENCES restaurants(id),created_at INTEGER NOT NULL,status TEXT NOT NULL,cancelled_at INTEGER,snapshot TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_restaurants_city_open ON restaurants(city,is_open);CREATE INDEX IF NOT EXISTS idx_dishes_restaurant ON dishes(restaurant_id);CREATE INDEX IF NOT EXISTS idx_dishes_diet_price ON dishes(veg_type,jain_friendly,price);CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id,created_at DESC);CREATE INDEX IF NOT EXISTS idx_previews_user ON previews(user_id);
`)}
const finite=n=>typeof n==='number'&&Number.isFinite(n);
const nonempty=s=>typeof s==='string'&&s.trim().length>0;
export function importDataset(dir=path.join(root,'dataset','twiggy_genie_v1')){
 const restaurants=JSON.parse(readFileSync(path.join(dir,'restaurants.json'),'utf8')),dishes=JSON.parse(readFileSync(path.join(dir,'dishes.json'),'utf8'));
 if(!Array.isArray(restaurants)||!Array.isArray(dishes))throw new Error('Dataset files must contain arrays');
 const result={restaurants:{imported:0,skipped:0},dishes:{imported:0,skipped:0},errors:[]};const ids=new Set(),dishIds=new Set();
 const putRestaurant=db.prepare(`INSERT INTO restaurants(id,name,city,cuisine,description,lat,lng,rating,open_hours,is_open,price_band) VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,city=excluded.city,cuisine=excluded.cuisine,description=excluded.description,lat=excluded.lat,lng=excluded.lng,rating=excluded.rating,open_hours=excluded.open_hours,is_open=excluded.is_open,price_band=excluded.price_band`);
 const putDish=db.prepare(`INSERT INTO dishes(id,restaurant_id,name,veg_type,jain_friendly,spice_level,allergens,price,prep_minutes,rating) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET restaurant_id=excluded.restaurant_id,name=excluded.name,veg_type=excluded.veg_type,jain_friendly=excluded.jain_friendly,spice_level=excluded.spice_level,allergens=excluded.allergens,price=excluded.price,prep_minutes=excluded.prep_minutes,rating=excluded.rating`);
 db.exec('BEGIN IMMEDIATE');try{
  for(const r of restaurants){if(!r||!nonempty(r.id)||ids.has(r.id)||![r.name,r.city,r.cuisine,r.description,r.open_hours].every(nonempty)||!finite(r.lat)||Math.abs(r.lat)>90||!finite(r.lng)||Math.abs(r.lng)>180||!finite(r.rating)||r.rating<0||r.rating>5||typeof r.is_open!=='boolean'||!Number.isInteger(r.price_band)){result.restaurants.skipped++;result.errors.push(`Invalid or duplicate restaurant ${r?.id??'(missing ID)'}`);continue}ids.add(r.id);putRestaurant.run(r.id,r.name,r.city,r.cuisine,r.description,r.lat,r.lng,r.rating,r.open_hours,Number(r.is_open),r.price_band);result.restaurants.imported++}
  for(const d of dishes){if(!d||!nonempty(d.id)||dishIds.has(d.id)||!ids.has(d.restaurant_id)||!nonempty(d.name)||!['veg','egg','nonveg'].includes(d.veg_type)||typeof d.jain_friendly!=='boolean'||!Number.isInteger(d.spice_level)||d.spice_level<0||d.spice_level>5||!Array.isArray(d.allergens)||!d.allergens.every(nonempty)||!Number.isInteger(d.price)||d.price<0||!Number.isInteger(d.prep_minutes)||d.prep_minutes<0||!finite(d.rating)||d.rating<0||d.rating>5){result.dishes.skipped++;result.errors.push(`Invalid or duplicate dish ${d?.id??'(missing ID)'}`);continue}dishIds.add(d.id);putDish.run(d.id,d.restaurant_id,d.name,d.veg_type,Number(d.jain_friendly),d.spice_level,JSON.stringify(d.allergens),d.price,d.prep_minutes,d.rating);result.dishes.imported++}
  db.exec('COMMIT');return result;
 }catch(e){db.exec('ROLLBACK');throw e}
}
initDb();
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))console.log(JSON.stringify(importDataset(process.argv[2]||undefined),null,2));
