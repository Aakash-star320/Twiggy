import {randomBytes,createHash,scryptSync,timingSafeEqual,randomUUID} from 'node:crypto';
import {z} from 'zod';
import {db} from './db.mjs';
const diets=z.enum(['veg','jain','eggetarian','nonveg']);
const profile=z.object({name:z.string().trim().min(1).max(100).optional(),city:z.enum(['Bengaluru','Mumbai','Delhi','Hyderabad','Chennai','Pune']),diet:diets,allergens:z.array(z.string().trim().min(1).max(80)).max(40),budget:z.number().int().min(0).max(1000000),address:z.string().trim().max(500).nullable().optional(),lat:z.number().min(-90).max(90).nullable().optional(),lng:z.number().min(-180).max(180).nullable().optional()}).strict().refine(v=>(v.lat==null)===(v.lng==null),{message:'Latitude and longitude must be supplied together'});
const signupSchema=profile.safeExtend({name:z.string().trim().min(1).max(100),email:z.string().trim().email().max(254).transform(v=>v.toLowerCase()),password:z.string().min(8).max(128)});
const fail=(status,message)=>Object.assign(new Error(message),{status});
const hashToken=t=>createHash('sha256').update(t).digest('hex');
function passwordHash(password){const salt=randomBytes(16).toString('hex');return `${salt}:${scryptSync(password,salt,64).toString('hex')}`}
function passwordMatch(password,encoded){const [salt,key]=encoded.split(':');const a=Buffer.from(key,'hex'),b=scryptSync(password,salt,64);return a.length===b.length&&timingSafeEqual(a,b)}
function publicUser(row){if(!row)return null;return {id:row.id,name:row.name,email:row.email,city:row.city,diet:row.diet,allergens:JSON.parse(row.allergens),budget:row.budget,address:row.address,lat:row.lat,lng:row.lng,version:row.version}}
function issue(id){const token=randomBytes(32).toString('base64url');db.prepare('INSERT INTO sessions(token_hash,user_id,created_at) VALUES(?,?,?)').run(hashToken(token),id,Date.now());return token}
function validated(schema,input){const result=schema.safeParse(input);if(!result.success)throw fail(400,result.error.issues.map(i=>i.message).join('; '));return result.data}
function insert(data,email=null,password=null){const id=randomUUID();db.prepare('INSERT INTO users(id,name,email,password_hash,city,diet,allergens,budget,address,lat,lng,version) VALUES(?,?,?,?,?,?,?,?,?,?,?,0)').run(id,data.name||'Evaluation user',email,password,data.city,data.diet,JSON.stringify(data.allergens),data.budget,data.address??null,data.lat??null,data.lng??null);return publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(id))}
export function register(input){const data=validated(signupSchema,input);if(db.prepare('SELECT id FROM users WHERE email=?').get(data.email))throw fail(409,'Email already registered');const user=insert(data,data.email,passwordHash(data.password));return {token:issue(user.id),user}}
export function login(input){const data=validated(z.object({email:z.string().email().transform(v=>v.toLowerCase()),password:z.string().max(128)}),input);const row=db.prepare('SELECT * FROM users WHERE email=?').get(data.email);if(!row?.password_hash||!passwordMatch(data.password,row.password_hash))throw fail(401,'Invalid email or password');return {token:issue(row.id),user:publicUser(row)}}
export function evalToken(input){const data=validated(profile,input);const user=insert(data);return {token:issue(user.id)}}
export function authenticate(token){if(!token)return null;const row=db.prepare('SELECT users.* FROM sessions JOIN users ON users.id=sessions.user_id WHERE sessions.token_hash=?').get(hashToken(token));return publicUser(row)}
export function logout(token){if(token)db.prepare('DELETE FROM sessions WHERE token_hash=?').run(hashToken(token))}
export function updateProfile(user,input){const data=validated(profile,{name:user.name,city:user.city,diet:user.diet,allergens:user.allergens,budget:user.budget,address:user.address,lat:user.lat,lng:user.lng,...input});db.prepare('UPDATE users SET name=?,city=?,diet=?,allergens=?,budget=?,address=?,lat=?,lng=?,version=version+1 WHERE id=?').run(data.name||user.name,data.city,data.diet,JSON.stringify(data.allergens),data.budget,data.address??null,data.lat??null,data.lng??null,user.id);return publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(user.id))}

