import {useEffect,useRef,useState} from 'react';
import * as T from 'three';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {EffectComposer} from 'three/examples/jsm/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/examples/jsm/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import {OutputPass} from 'three/examples/jsm/postprocessing/OutputPass.js';
import {makeDish} from './scenes/DishStage';
import {makeCity} from './scenes/CityStage';
import {makeHeart} from './scenes/HeartStage';
import {makeRibbon,studioEnvironment} from './scenes/Optics';
import {makeCloche} from './scenes/Cloche';
let sharedRenderer:T.WebGLRenderer|undefined;
type Kind='dish'|'city'|'heart'|'cloche';
export default function Scene({kind,dish=0}:{kind:Kind;dish?:number}){
 const host=useRef<HTMLDivElement>(null),action=useRef<(key:string)=>void>(()=>{});
 const [expanded,setExpanded]=useState(false),[selected,setSelected]=useState(''),[failed,setFailed]=useState(false);
 useEffect(()=>{
  if(!host.current)return;
  const el=host.current;let renderer:T.WebGLRenderer;
  try{renderer=sharedRenderer??(sharedRenderer=new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:'high-performance'}))}catch{setFailed(true);return}
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.setClearColor(0x000000,0);renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.0;renderer.outputColorSpace=T.SRGBColorSpace;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;
  el.appendChild(renderer.domElement);
  const scene=new T.Scene(),environment=studioEnvironment(renderer,kind);scene.environment=environment.texture;scene.environmentIntensity=kind==='city'?.38:kind==='heart'?1.05:.65;
  const camera=new T.PerspectiveCamera(kind==='city'?39:34,1,.06,160);
  const initial=kind==='city'?new T.Vector3(0,14,27):kind==='heart'?new T.Vector3(0,.25,5.7):new T.Vector3(0,2.05,5.35);
  const target=new T.Vector3(0,kind==='dish'?.65:kind==='city'?.6:0,0);camera.position.copy(initial);
  const controls=new OrbitControls(camera,el);controls.target.copy(target);controls.enableDamping=true;controls.dampingFactor=.09;controls.enablePan=kind==='city';controls.enableZoom=kind==='city';controls.minDistance=kind==='city'?3.2:3.5;controls.maxDistance=36;controls.minPolarAngle=.21;controls.maxPolarAngle=Math.PI*.47;controls.rotateSpeed=.55;controls.update();
  scene.add(new T.HemisphereLight('#b2a0d0','#08040a',kind==='city'?.5:.28));
  const key=new T.DirectionalLight('#fff0d9',kind==='city'?2.1:3.1);key.position.set(-3,6,4);key.castShadow=true;key.shadow.mapSize.set(2048,2048);const extent=kind==='city'?18:4;Object.assign(key.shadow.camera,{left:-extent,right:extent,top:extent,bottom:-extent,near:.1,far:65});key.shadow.bias=-.00015;key.shadow.normalBias=.025;key.shadow.radius=3;scene.add(key);
  const rim=new T.DirectionalLight('#c83aff',kind==='city'?2.2:4);rim.position.set(4,2,-4);scene.add(rim);
  const fill=new T.DirectionalLight('#8ddaff',kind==='city'?.6:1);fill.position.set(-4,1,0);scene.add(fill);
  const object=kind==='city'?makeCity():kind==='heart'?makeHeart():kind==='cloche'?makeCloche():makeDish(dish);
  if(kind!=='city')object.add(makeRibbon(kind==='heart'?'heart':'dish'));scene.add(object);
  object.traverse(o=>{if(o instanceof T.Mesh){o.castShadow=true;o.receiveShadow=true}});
  const labelElements:Array<{element:HTMLSpanElement;position:T.Vector3}>=[];
  if(kind==='city')for(const label of object.userData.labels||[]){const element=document.createElement('span');element.className='scene-endpoint';element.textContent=label.name;el.appendChild(element);labelElements.push({element,position:label.position})}
  const projected=new T.Vector3();
  if(kind==='city'){scene.fog=new T.FogExp2('#090512',.022);}
  const composer=new EffectComposer(renderer),renderPass=new RenderPass(scene,camera),bloom=new UnrealBloomPass(new T.Vector2(900,900),kind==='city'?.38:.23,.45,1.15);
  // Preserve the scene's coverage during the additive optical bloom pass.
  bloom.blendMaterial.blending=T.CustomBlending;bloom.blendMaterial.blendSrc=T.OneFactor;bloom.blendMaterial.blendDst=T.OneFactor;bloom.blendMaterial.blendSrcAlpha=T.ZeroFactor;bloom.blendMaterial.blendDstAlpha=T.OneFactor;
  composer.addPass(renderPass);composer.addPass(bloom);composer.addPass(new OutputPass());
  const resize=new ResizeObserver(()=>{const {width,height}=el.getBoundingClientRect();if(!width||!height)return;renderer.setSize(width,height);composer.setSize(width,height);camera.aspect=width/height;camera.updateProjectionMatrix()});resize.observe(el);
  let frame=0,drag=false;const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches,start=performance.now();
  function render(){frame=requestAnimationFrame(render);if(document.hidden)return;const time=(performance.now()-start)/1000;if(!reduced){if(kind!=='city')object.position.y=Math.sin(time*.8)*.025;object.userData.animate?.(time)}controls.update();for(const label of labelElements){projected.copy(label.position).project(camera);label.element.style.left=`${(projected.x*.5+.5)*el.clientWidth}px`;label.element.style.top=`${(-projected.y*.5+.5)*el.clientHeight}px`;label.element.style.opacity=projected.z<1&&Math.abs(projected.x)<.92&&Math.abs(projected.y)<.93?'1':'0'}composer.render()}
  render();
  const reset=()=>{camera.position.copy(initial);controls.target.copy(target);controls.update();setSelected('')};
  const keyboard=(e:KeyboardEvent)=>{if(e.key==='Home'){e.preventDefault();reset();return}if(!['+','=','-','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();const offset=camera.position.clone().sub(controls.target);if(e.key==='+'||e.key==='=')offset.multiplyScalar(.82);else if(e.key==='-')offset.multiplyScalar(1/.82);else{const s=new T.Spherical().setFromVector3(offset);if(e.key==='ArrowLeft')s.theta-=.14;if(e.key==='ArrowRight')s.theta+=.14;if(e.key==='ArrowUp')s.phi=Math.max(.2,s.phi-.14);if(e.key==='ArrowDown')s.phi=Math.min(1.4,s.phi+.14);offset.setFromSpherical(s)}camera.position.copy(controls.target).add(offset);controls.update()};
  action.current=key=>keyboard(new KeyboardEvent('keydown',{key}));
  const ray=new T.Raycaster(),pointer=new T.Vector2();let downX=0,downY=0;
  const down=(e:PointerEvent)=>{downX=e.clientX;downY=e.clientY;drag=true};
  const pick=(e:PointerEvent)=>{drag=false;if(kind!=='city'||Math.hypot(e.clientX-downX,e.clientY-downY)>5)return;const r=el.getBoundingClientRect();pointer.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);ray.setFromCamera(pointer,camera);for(const hit of ray.intersectObject(object,true)){let found:T.Object3D|null=hit.object;while(found&&!found.userData.name)found=found.parent;if(found){setSelected(found.userData.name);const bounds=new T.Box3().setFromObject(found),center=bounds.getCenter(new T.Vector3()),size=bounds.getSize(new T.Vector3()).length();controls.target.copy(center);camera.position.copy(center).add(new T.Vector3(1,.7,1).normalize().multiplyScalar(Math.max(4,size*1.3)));controls.update();break}}};
  const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'){setSelected('');setExpanded(false)}};
  const cancel=()=>{drag=false};void drag;
  window.addEventListener('keydown',escape);el.addEventListener('pointerdown',down);el.addEventListener('pointerup',pick);el.addEventListener('pointercancel',cancel);el.addEventListener('keydown',keyboard);el.addEventListener('dblclick',reset);
  return()=>{cancelAnimationFrame(frame);labelElements.forEach(l=>l.element.remove());resize.disconnect();controls.dispose();composer.dispose();bloom.dispose();window.removeEventListener('keydown',escape);el.removeEventListener('pointerdown',down);el.removeEventListener('pointerup',pick);el.removeEventListener('pointercancel',cancel);el.removeEventListener('keydown',keyboard);el.removeEventListener('dblclick',reset);const disposed=new Set<T.Material|T.Texture|T.BufferGeometry>();scene.traverse(o=>{if(o instanceof T.Mesh){if(!disposed.has(o.geometry)){disposed.add(o.geometry);o.geometry.dispose()}for(const m of Array.isArray(o.material)?o.material:[o.material]){if(disposed.has(m))continue;disposed.add(m);for(const value of Object.values(m))if(value instanceof T.Texture&&!disposed.has(value)){disposed.add(value);value.dispose()}m.dispose()}}});environment.dispose();renderer.domElement.remove()};
 },[kind,dish]);
 return <div className={`scene-stage ${expanded?'scene-expanded':''}`}><div ref={host} tabIndex={0} role="img" aria-label={`Interactive 3D ${kind}. Drag to orbit. Arrow keys rotate, Home resets.`} className="scene-canvas"/>{failed&&<p className="scene-error">3D is unavailable in this browser.</p>}{kind==='city'&&<><p className="scene-instruction">Drag to orbit · Scroll to zoom</p><div className="scene-toolbar">{[['−','Zoom out','-'],['+','Zoom in','+'],['↺','Reset view','Home']].map(([label,title,key])=><button key={key} aria-label={title} title={title} onClick={()=>action.current(key)}>{label}</button>)}<button aria-label={expanded?'Close city viewer':'Expand city'} onClick={()=>setExpanded(!expanded)}>{expanded?'×':'⛶'}</button></div>{selected&&<button className="scene-selection" onClick={()=>setSelected('')}>{selected} ×</button>}</>}</div>
}

