import express,{Router} from 'express';
import {z} from 'zod';
import {getConversation} from './store.mjs';

const GROQ='https://api.groq.com/openai/v1/audio';
const fail=(message,status)=>Object.assign(new Error(message),{status,expose:true});
const extensions={'audio/webm':'webm','audio/ogg':'ogg','audio/mp4':'mp4','audio/mpeg':'mp3','audio/wav':'wav'};

/** Per-user fixed window so one account cannot run up the audio bill. */
function limiter(max){const seen=new Map();return (req,res,next)=>{const now=Date.now();let slot=seen.get(req.user.id);if(!slot||now-slot.start>60000){slot={start:now,count:0};seen.set(req.user.id,slot)}if(++slot.count>max)return res.status(429).json({error:'Too many voice requests. Please wait a minute.'});next()}}
const ownsConversation=async (req,res,next)=>{try{await getConversation(req.user,req.params.id);next()}catch(e){next(e)}};

async function groqAudio(path,options){
 const key=process.env.GROQ_API_KEY;if(!key)throw fail('Voice is unavailable because GROQ_API_KEY is not configured.',503);
 let response;
 try{response=await fetch(`${GROQ}/${path}`,{method:'POST',...options,headers:{Authorization:`Bearer ${key}`,...options.headers},signal:AbortSignal.timeout(30000)})}catch{throw fail('Could not reach the voice service. Please try again.',503)}
 if(!response.ok){const detail=await response.text();console.error(`Groq ${path} failed (${response.status}): ${detail.slice(0,300)}`);if(/model_permission_blocked|model_terms_required/.test(detail))throw fail('This voice model is not enabled in the Groq account yet.',503);throw response.status===429?fail('The voice service is busy. Please try again shortly.',429):fail('The voice service could not process that request.',502)}
 return response;
}
// The shared error handler hides 5xx messages, so voice errors are answered here.
const handle=fn=>async(req,res,next)=>{try{await fn(req,res)}catch(e){if(e.expose)return res.status(e.status).json({error:e.message});next(e)}};

export const voiceRouter=Router();

voiceRouter.post('/conversations/:id/transcribe',ownsConversation,limiter(20),express.raw({type:Object.keys(extensions),limit:'5mb'}),handle(async(req,res)=>{
 const type=(req.get('content-type')||'').split(';')[0].trim().toLowerCase();
 if(!extensions[type]||!Buffer.isBuffer(req.body)||!req.body.length)throw fail('Send a short audio recording.',400);
 const form=new FormData();
 form.append('file',new Blob([req.body],{type}),`speech.${extensions[type]}`);
 form.append('model',process.env.GROQ_STT_MODEL||'whisper-large-v3-turbo');
 form.append('language','en');
 const result=await (await groqAudio('transcriptions',{body:form})).json();
 res.json({text:String(result.text||'').trim()});
}));

voiceRouter.post('/conversations/:id/speech',ownsConversation,limiter(60),handle(async(req,res)=>{
 const parsed=z.object({text:z.string().trim().min(1).max(200)}).strict().safeParse(req.body);
 if(!parsed.success)throw fail('Speech text must contain 1-200 characters.',400);
 const response=await groqAudio('speech',{headers:{'Content-Type':'application/json'},body:JSON.stringify({model:process.env.GROQ_TTS_MODEL||'canopylabs/orpheus-v1-english',voice:process.env.GROQ_TTS_VOICE||'hannah',input:parsed.data.text,response_format:'wav'})});
 res.type('audio/wav').send(Buffer.from(await response.arrayBuffer()));
}));
