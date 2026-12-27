import {useCallback,useEffect,useRef,useState} from 'react';
import {audioRequest} from './api';

const path=(conversation:string,action:string)=>`/genie/conversations/${encodeURIComponent(conversation)}/${action}`;
const MAX_RECORDING_MS=60000,MAX_SPOKEN_CHARS=1000,CHUNK_CHARS=200;

/** Record a short clip and hand back its English transcript for the user to review. */
export function useVoiceInput(conversation:string,onText:(text:string)=>void){
 const [status,setStatus]=useState<'idle'|'recording'|'transcribing'>('idle'),[error,setError]=useState('');
 const recorder=useRef<MediaRecorder|null>(null),session=useRef(0),starting=useRef(false),latest=useRef(onText);latest.current=onText;
 const stop=useCallback(()=>{if(recorder.current?.state==='recording')recorder.current.stop()},[]);
 useEffect(()=>{setStatus('idle');setError('');return()=>{session.current++;starting.current=false;stop()}},[conversation,stop]);
 async function start(){
  if(starting.current||status!=='idle')return;setError('');
  if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==='undefined'){setError('Voice input needs a supported browser on localhost or HTTPS.');return}
  starting.current=true;const id=++session.current;let stream:MediaStream;
  try{stream=await navigator.mediaDevices.getUserMedia({audio:true})}catch(e){starting.current=false;setError(e instanceof DOMException&&e.name==='NotAllowedError'?'Microphone access is blocked. Allow it in your browser.':'No working microphone was found.');return}
  const release=()=>stream.getTracks().forEach(track=>track.stop());
  if(id!==session.current){release();return}
  starting.current=false;
  const active=new MediaRecorder(stream),parts:Blob[]=[];recorder.current=active;
  const timer=window.setTimeout(()=>{if(active.state==='recording')active.stop()},MAX_RECORDING_MS);
  active.ondataavailable=e=>{if(e.data.size)parts.push(e.data)};
  active.onstop=async()=>{
   window.clearTimeout(timer);release();if(id!==session.current)return;
   const type=(active.mimeType||'audio/webm').split(';')[0];setStatus('transcribing');
   try{const response=await audioRequest(path(conversation,'transcribe'),new Blob(parts,{type}),type);const {text}=await response.json();if(id!==session.current)return;if(text)latest.current(text);else setError('I did not catch that. Please try again.')}
   catch(e){if(id===session.current)setError(e instanceof Error?e.message:'Could not transcribe your recording.')}
   finally{if(id===session.current)setStatus('idle')}
  };
  active.start();setStatus('recording');
 }
 return {status,error,start,stop};
}

/** Turn chat markup into plain sentences and split them to fit the speech model's input limit. */
function speechChunks(reply:string){
 let text=reply.replace(/\[([^\]]+)\]\([^)]*\)/g,'$1').replace(/₹\s?([\d,]+(?:\.\d+)?)/g,'$1 rupees').replace(/[*_#`|>]/g,'').replace(/\s*\n+\s*/g,'. ').replace(/([.!?:;,])\./g,'$1').replace(/\s+/g,' ').trim();
 if(text.length>MAX_SPOKEN_CHARS)text=text.slice(0,text.lastIndexOf(' ',MAX_SPOKEN_CHARS))+'. The rest is on screen.';
 const chunks:string[]=[];let current='';
 for(const sentence of text.split(/(?<=[.!?])\s+/))for(const word of sentence.split(' ').map(w=>w.slice(0,CHUNK_CHARS))){
  if(current&&current.length+word.length+1>CHUNK_CHARS){const cut=current.search(/[.!?][^.!?]*$/);if(cut>80){chunks.push(current.slice(0,cut+1));current=current.slice(cut+1).trim()}if(current.length+word.length+1>CHUNK_CHARS){chunks.push(current);current=''}}
  current=current?`${current} ${word}`:word;
 }
 if(current)chunks.push(current);
 return chunks;
}

/** Speak finished replies with Groq, falling back to the browser voice if Groq is unavailable. */
export function useReadAloud(conversation:string){
 const [enabled,setEnabled]=useState(()=>localStorage.getItem('twiggy_read_aloud')==='1'),[speaking,setSpeaking]=useState(false);
 const enabledRef=useRef(enabled),controller=useRef<AbortController|null>(null),finish=useRef<(()=>void)|null>(null);
 const stop=useCallback(()=>{controller.current?.abort();controller.current=null;finish.current?.();window.speechSynthesis?.cancel();setSpeaking(false)},[]);
 useEffect(()=>stop,[conversation,stop]);
 function toggle(){const next=!enabledRef.current;enabledRef.current=next;setEnabled(next);localStorage.setItem('twiggy_read_aloud',next?'1':'0');if(!next)stop()}
 function play(blob:Blob){return new Promise<void>((resolve,reject)=>{const url=URL.createObjectURL(blob),audio=new Audio(url);const done=(error?:unknown)=>{finish.current=null;audio.pause();URL.revokeObjectURL(url);if(error)reject(error);else resolve()};finish.current=()=>done();audio.onended=()=>done();audio.onerror=()=>done(new Error('Audio playback failed'));audio.play().catch(done)})}
 function browserSpeak(text:string){return new Promise<void>(resolve=>{if(!window.speechSynthesis){resolve();return}const speech=new SpeechSynthesisUtterance(text);speech.lang='en-IN';const done=()=>{finish.current=null;resolve()};finish.current=done;speech.onend=done;speech.onerror=done;window.speechSynthesis.speak(speech)})}
 async function speak(reply:string){
  if(!enabledRef.current||!conversation)return;const chunks=speechChunks(reply);if(!chunks.length)return;
  stop();const active=new AbortController();controller.current=active;setSpeaking(true);
  const load=(text:string)=>{const pending=audioRequest(path(conversation,'speech'),JSON.stringify({text}),'application/json',active.signal).then(r=>r.blob());pending.catch(()=>{});return pending};
  let index=0;
  try{let next=load(chunks[0]);for(;index<chunks.length;index++){const blob=await next;if(active.signal.aborted)return;if(index+1<chunks.length)next=load(chunks[index+1]);await play(blob);if(active.signal.aborted)return}}
  catch{if(!active.signal.aborted)await browserSpeak(chunks.slice(index).join(' '))}
  if(controller.current===active){controller.current=null;setSpeaking(false)}
 }
 return {enabled,speaking,toggle,stop,speak};
}
