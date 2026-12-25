import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Original, locally authored miniature Bengaluru. No external image/model dependencies. */
export function makeCity():T.Group {
 const city=new T.Group();
 let seed=4821;
 const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 const physical=(color:string,roughness=.35,metalness=.12)=>new T.MeshStandardMaterial({color,roughness,metalness});
 const ink=physical('#15101f',.32,.55), graphite=physical('#100e1b',.31,.5), lilac=new T.MeshStandardMaterial({color:'#a077bb',emissive:'#7425a1',emissiveIntensity:.32,roughness:.22,metalness:.65}), stone=physical('#8c7770',.72), trim=physical('#a99a9b',.3,.45), leaves=physical('#1f3820',.84), bark=physical('#34251e',.9), brass=physical('#8c633d',.36,.6);
 const amber=new T.MeshStandardMaterial({color:'#ffb252',emissive:'#ff8a26',emissiveIntensity:2.2,roughness:.45});
 const neon=new T.MeshStandardMaterial({color:'#d7adff',emissive:'#b85bff',emissiveIntensity:3.4,roughness:.18,metalness:.4});
 const cream=physical('#a99689',.65), glass=new T.MeshPhysicalMaterial({color:'#292235',metalness:.6,roughness:.12,clearcoat:1});
 const batches=new Map<T.Material,T.BufferGeometry[]>();
 function box(parent:T.Object3D,w:number,h:number,d:number,x:number,y:number,z:number,m:T.Material,batch=false){
   const g=new T.BoxGeometry(w,h,d);if(batch){g.translate(x,y,z);const list=batches.get(m)||[];list.push(g);batches.set(m,list);return undefined;}
   const o=new T.Mesh(g,m);o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;parent.add(o);return o;
 }
 function object(parent:T.Object3D,g:T.BufferGeometry,m:T.Material|T.Material[],x:number,y:number,z:number){const o=new T.Mesh(g,m);o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;parent.add(o);return o;}
 function cylinder(parent:T.Object3D,rt:number,rb:number,h:number,x:number,y:number,z:number,m:T.Material,n=16){return object(parent,new T.CylinderGeometry(rt,rb,h,n),m,x,y,z);}
 function curve(parent:T.Object3D,points:T.Vector3[],radius:number,m:T.Material,segments=80){return object(parent,new T.TubeGeometry(new T.CatmullRomCurve3(points),segments,radius,8,false),m,0,0,0);}
 function lightPool(x:number,z:number,color:string,size:number){const canvas=document.createElement('canvas');canvas.width=canvas.height=64;const ctx=canvas.getContext('2d')!;const g=ctx.createRadialGradient(32,32,1,32,32,31);g.addColorStop(0,color);g.addColorStop(.35,color+'80');g.addColorStop(1,color+'00');ctx.fillStyle=g;ctx.fillRect(0,0,64,64);const tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace;const m=new T.MeshBasicMaterial({map:tex,transparent:true,opacity:.5,depthWrite:false,blending:T.AdditiveBlending});const o=object(city,new T.PlaneGeometry(size,size),m,x,.025,z);o.rotation.x=-Math.PI/2;}
 // Stone pavement is a real ground mesh with a locally generated rough wet paver texture.
 const groundCanvas=document.createElement('canvas');groundCanvas.width=groundCanvas.height=512;const gc=groundCanvas.getContext('2d')!;gc.fillStyle='#18131e';gc.fillRect(0,0,512,512);
 for(let y=0;y<512;y+=32)for(let x=0;x<512;x+=64){const ox=y%64?32:0;gc.fillStyle=`hsl(269 12% ${8+random()*5}%)`;gc.fillRect(x+ox+1,y+1,62,30);gc.fillStyle='#302435';gc.fillRect(x+ox+2,y+2,60,1);}
 const groundTex=new T.CanvasTexture(groundCanvas);groundTex.wrapS=groundTex.wrapT=T.RepeatWrapping;groundTex.repeat.set(10,8);groundTex.colorSpace=T.SRGBColorSpace;
 box(city,32,.16,27,0,-.13,0,new T.MeshStandardMaterial({map:groundTex,roughness:.3,metalness:.34}));
 // Small real facade bays plus textured variation give towers depth at every camera angle.
 function facadeTexture(floors:number,bays:number,family:number){const canvas=document.createElement('canvas');canvas.width=256;canvas.height=512;const ctx=canvas.getContext('2d')!;ctx.fillStyle=['#12101f','#17111e','#10151e','#171222'][family%4];ctx.fillRect(0,0,256,512);const cw=256/bays,ch=512/floors;
  for(let y=0;y<floors;y++)for(let x=0;x<bays;x++){ctx.fillStyle='#32293f';ctx.fillRect(x*cw,y*ch,cw-1,ch-2);ctx.fillStyle=random()>.49?['#d9964b','#eab66b','#926241','#f2b25d'][Math.floor(random()*4)]:'#141522';ctx.fillRect(x*cw+4,y*ch+5,cw-9,ch-10);ctx.fillStyle='#1e1929';ctx.fillRect(x*cw+cw*.49,y*ch+5,2,ch-10);ctx.fillStyle='#5a4562';ctx.fillRect(x*cw+1,y*ch+1,cw-2,1);}
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;return map;
 }
 const facadeMaterials:T.MeshStandardMaterial[]=[];
 for(let i=0;i<6;i++){const map=facadeTexture(14,5,i);facadeMaterials.push(new T.MeshStandardMaterial({map,emissiveMap:map,emissive:'#ffc382',emissiveIntensity:1.0,metalness:.52,roughness:.28}));}
 function tower(x:number,z:number,height:number,width:number,depth:number,family:number){const building=new T.Group();building.position.set(x,0,z);building.userData.name=['Lavender Residences','Indigo House','Orchid Tower','Koramangala Studios','Pearl Offices','Garden Apartments'][family%6];city.add(building);
  const body=object(building,new T.BoxGeometry(width,height,depth),[facadeMaterials[family%6],facadeMaterials[(family+1)%6],graphite,graphite,facadeMaterials[family%6],facadeMaterials[(family+2)%6]],0,height/2,0);
  body.userData.name=building.userData.name;
  // Stepped crowns, roof parapets and visible HVAC create an architectural silhouette.
  const levels=family%3===0?3:family%2===0?2:1;
  for(let k=0;k<levels;k++){const fw=width*(1-k*.16),fd=depth*(1-k*.14),yh=height+k*.23;
   box(city,fw+.12,.07,fd+.12,x,yh,z,lilac,true);
   if(k<levels-1)box(city,fw*.78,.2,fd*.78,x,yh+.12,z,graphite,true);
   for(const sx of [-1,1])box(city,.025,.13,fd,x+sx*fw/2,yh+.08,z,lilac,true);
   for(const sz of [-1,1])box(city,fw,.13,.025,x,yh+.08,z+sz*fd/2,lilac,true);
  }
  box(city,.36,.22,.42,x+width*.18,height+.18,z,trim,true);box(city,.2,.27,.3,x-width*.2,height+.2,z-depth*.2,ink,true);
  // Recessed vertical mullions on all four sides and floor slab ledges.
  for(const sx of [-1,1])for(const sz of [-1,1])box(city,.045,height,.045,x+sx*(width/2+.015),height/2,z+sz*(depth/2+.015),lilac,true);
  for(let q=1;q<4;q++)for(const sz of [-1,1])box(city,.025,height,.035,x-width/2+width*q/4,height/2,z+sz*(depth/2+.025),ink,true);
  for(let q=1;q<4;q++)for(const sx of [-1,1])box(city,.035,height,.025,x+sx*(width/2+.025),height/2,z-depth/2+depth*q/4,ink,true);
  for(let y=.65;y<height;y+=.65){for(const sz of [-1,1])box(city,width+.045,.026,.045,x,y,z+sz*(depth/2+.025),lilac,true);for(const sx of [-1,1])box(city,.045,.026,depth+.045,x+sx*(width/2+.025),y,z,lilac,true);}
  box(city,width+.26,.14,depth+.28,x,.08,z,stone,true);box(city,.28,.55,.025,x,.32,z+depth/2+.04,glass,true);
 }
 const pathPoints=[[-5.5,5],[-3.1,4.5],[-1.4,3],[-2.2,1.1],[-.5,-.4],[2.7,-1.1],[4.7,-2.8],[5.2,-4.6]].map(([x,z])=>new T.Vector3(x,.1,z));
 const roadCurve=new T.CatmullRomCurve3(pathPoints);const samples=roadCurve.getPoints(256);
 const nearRoad=(x:number,z:number,margin:number)=>samples.some(p=>Math.hypot(x-p.x,z-p.z)<margin);
 // Deliberately composed clustered skyline: tall behind, low around the central ribbon.
 const placements=[[-12,-10,7],[-9,-11,8.5],[-3,-11,9],[0,-10,7.2],[3,-10,8.7],[9,-10,7.2],[12,-11,5.4],[-12,-6,4.9],[-9,-5,5.4],[-2,-6,5],[1,-6,4.2],[10,-5,5.8],[13,-5,4.1],[-12,-1,3.2],[-8,-1,4.3],[6,2,3.2],[9,0,4.4],[12,1,5.4],[-11,4,3.6],[-9,7,2.5],[2,5,3.3],[5,6,4.2],[9,5,5.6],[12,7,4.4],[-12,10,2.7],[-2,10,2.4],[3,10,2.3],[8,11,2.9],[12,11,3.9],[-14,-13,5],[-6,-14,7],[6,-14,6.5],[13,-14,4.5],[-14,1,4.8],[14,-1,6.4],[-14,6,3.8],[14,5,4.3]];
 placements.forEach(([x,z,h],i)=>{if(!nearRoad(x,z,2.25)&&Math.hypot(x+5.5,z-5)>3.2&&Math.hypot(x-5.2,z+4.6)>3.2&&Math.hypot(x+6,z+7)>3.1)tower(x,z,h,1.1+random()*.85,1.15+random()*.8,i%6);});
 // Route road is a swept XZ strip, not a floating cylinder. Layered glass rides over asphalt.
 function roadStrip(width:number,y:number,material:T.Material){const positions:number[]=[],uv:number[]=[],indices:number[]=[];for(let i=0;i<=256;i++){const t=i/256,p=roadCurve.getPointAt(t),dir=roadCurve.getTangentAt(t),n=new T.Vector3(-dir.z,0,dir.x).normalize();for(const side of [-1,1]){positions.push(p.x+n.x*width*.5*side,y,p.z+n.z*width*.5*side);uv.push(side<0?0:1,t*15);}if(i<256){const k=i*2;indices.push(k,k+1,k+2,k+1,k+3,k+2);}}const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(indices);g.computeVertexNormals();return object(city,g,material,0,0,0);}
 roadStrip(1.65,.016,physical('#352b3d',.28,.28));roadStrip(1.38,.03,physical('#18131f',.26,.4));
 const routeMaterial=new T.MeshPhysicalMaterial({color:'#8d3cce',emissive:'#6f20b1',emissiveIntensity:.8,metalness:.65,roughness:.12,clearcoat:1,iridescence:1,side:T.DoubleSide});roadStrip(.7,.07,routeMaterial);
 for(const offset of [-.31,-.23,.12,.3]){const pts=samples.map((p,i)=>{const n=roadCurve.getTangent(i/256);return new T.Vector3(p.x-n.z*offset,.09,p.z+n.x*offset);});curve(city,pts,.014,offset<0?neon:new T.MeshStandardMaterial({color:'#d2eaff',emissive:'#87baff',emissiveIntensity:3.2}),160);}
 // Building landmark: illuminated colonnade, central dome and four smaller finials.
 const landmark=new T.Group();landmark.position.set(-6,0,-7);landmark.userData.name='Vidhana Soudha';city.add(landmark);
 const sandstone=physical('#967b60',.7), warmStone=new T.MeshStandardMaterial({color:'#c8a46c',emissive:'#9b5825',emissiveIntensity:.18,roughness:.6});
 box(landmark,5.4,.23,2.5,0,.12,0,stone);box(landmark,5,.9,2,0,.65,0,sandstone);box(landmark,5.3,.16,2.3,0,1.15,0,warmStone);
 for(let i=0;i<15;i++){cylinder(landmark,.055,.075,1.15,-2.35+i*.335,.9,1.08,warmStone,12);box(landmark,.16,.08,.2,-2.35+i*.335,1.45,1.08,trim);}
 for(const x of [-2.2,-.8,.8,2.2]){box(landmark,.75,.65,1.55,x,1.45,0,sandstone);const dome=object(landmark,new T.SphereGeometry(.39,24,16,0,Math.PI*2,0,Math.PI/2),warmStone,x,1.8,0);dome.scale.y=.8;cylinder(landmark,.025,.055,.28,x,2.16,0,brass);}
 box(landmark,1.45,.75,1.6,0,1.7,0,warmStone);cylinder(landmark,.64,.7,.3,0,2.2,0,warmStone,32);object(landmark,new T.SphereGeometry(.66,32,20,0,Math.PI*2,0,Math.PI/2),warmStone,0,2.35,0).scale.y=.85;cylinder(landmark,.055,.095,.37,0,3.05,0,brass);object(landmark,new T.SphereGeometry(.09,12,8),brass,0,3.27,0);
 for(let i=0;i<8;i++){box(landmark,.14,.35,.025,-2+i*.56,.8,1.015,amber);lightPool(-8+i*.58,-5.9,'#f9a14b',1.9);}
 // The Wok Company restaurant is open at the front: windows frame genuine interior geometry.
 const shop=new T.Group();shop.position.set(-5.5,0,5);shop.userData.name='The Wok Company';shop.scale.y=1.15;city.add(shop);
 const timber=physical('#392327',.55), burgundy=physical('#59153e',.34), pink=new T.MeshStandardMaterial({color:'#c05b9c',emissive:'#70254e',emissiveIntensity:.3,roughness:.38});
 box(shop,3.5,.15,2.7,0,.08,0,stone);box(shop,3.15,1.85,.12,0,1,-1.15,timber);for(const side of [-1,1])box(shop,.12,1.85,2.4,side*1.58,1,0,timber);
 box(shop,3.5,.2,2.8,0,1.95,0,ink);box(shop,3.25,.1,2.5,0,2.09,0,burgundy);box(shop,3.35,.13,.28,0,1.65,1.2,timber);
 // Four-sided window frames, door, rails and step.
 for(let i=0;i<=6;i++)box(shop,.045,1.55,.065,-1.5+i*.5,.92,1.24,brass);
 for(const y of [.25,1.68])box(shop,3.1,.045,.07,0,y,1.24,brass);
 box(shop,3,.1,.65,0,.06,1.65,stone);box(shop,2.8,.07,.48,0,.13,1.53,trim);
 box(shop,.08,.22,.06,.3,.89,1.31,brass);
 // Vertical awning segments curve down at the front; stripe pattern is real surface geometry.
 for(let i=0;i<20;i++){const m=i%2?pink:burgundy;const awning=box(shop,.17,.055,.95,-1.62+i*.17,1.67,1.54,m)!;awning.rotation.x=.18;box(shop,.17,.2,.045,-1.62+i*.17,1.48,2.0,m);}
 // Interior warm emissive back panel, menu boards, pendant fixtures, tables and chairs.
 box(shop,2.9,.5,.025,0,1.35,-1.07,new T.MeshStandardMaterial({color:'#d19d58',emissive:'#f09030',emissiveIntensity:.85}));
 for(const x of [-.93,0,.93]){cylinder(shop,.012,.012,.44,x,1.5,.25,ink,8);object(shop,new T.ConeGeometry(.17,.13,16),brass,x,1.25,.25);object(shop,new T.SphereGeometry(.06,12,8),amber,x,1.18,.25);}
 for(const x of [-.9,.85])for(const z of [-.45,.55]){cylinder(shop,.25,.25,.06,x,.63,z,timber,24);cylinder(shop,.025,.05,.53,x,.34,z,brass,10);for(const side of [-1,1]){box(shop,.24,.045,.25,x+side*.36,.35,z,timber);box(shop,.035,.35,.25,x+side*.47,.49,z,timber);for(const f of [-1,1])box(shop,.025,.31,.025,x+side*.36+f*.09,.17,z+.08,brass);}object(shop,new T.SphereGeometry(.04,8,8),amber,x,.7,z);}
 // A tiny glowing bowl sign with rim, noodles and three steam curls.
 const sign=new T.Group();sign.position.set(0,2.27,1.05);shop.add(sign);const bowlSign=object(sign,new T.SphereGeometry(.32,24,12,0,Math.PI*2,Math.PI/2,Math.PI/2),neon,0,0,0);bowlSign.scale.z=.25;
 const signRim=object(sign,new T.TorusGeometry(.31,.018,8,36),neon,0,.02,0);signRim.rotation.x=Math.PI/2;
 for(let i=0;i<3;i++)curve(sign,[new T.Vector3(-.15+i*.14,.19,0),new T.Vector3(-.2+i*.14,.32,0),new T.Vector3(-.1+i*.14,.46,0),new T.Vector3(-.15+i*.14,.58,0)],.014,neon,25);
 const shopLight=new T.PointLight('#ffad62',2.7,5,2);shopLight.position.set(0,.9,.5);shop.add(shopLight);lightPool(-5.5,6.6,'#ff9c45',4.5);
 // Parked scooter, including wheel rims, body shell, seat, handlebar, parcel and front fork.
 const scooter=new T.Group();scooter.position.set(1.8,.2,1.8);scooter.rotation.y=-.45;shop.add(scooter);const scooterMat=new T.MeshPhysicalMaterial({color:'#be8bd9',metalness:.45,roughness:.2,clearcoat:1});
 for(const x of [-.42,.45]){const wheel=object(scooter,new T.TorusGeometry(.21,.055,10,24),graphite,x,.18,0);wheel.rotation.y=Math.PI/2;const rim=object(scooter,new T.TorusGeometry(.12,.025,8,20),trim,x,.18,0);rim.rotation.y=Math.PI/2;}
 box(scooter,.65,.26,.28,-.1,.42,0,scooterMat);box(scooter,.48,.07,.32,-.22,.6,0,ink);const fork=box(scooter,.08,.52,.09,.38,.4,0,trim)!;fork.rotation.z=-.2;box(scooter,.2,.45,.3,.28,.6,0,scooterMat);box(scooter,.08,.04,.55,.35,.91,0,trim);box(scooter,.45,.38,.42,-.42,.85,0,scooterMat);box(scooter,.02,.18,.22,-.655,.86,0,neon);
 // Villa home: staggered slabs, glazing, balustrades, roof garden and polished location pin.
 const home=new T.Group();home.position.set(5.2,0,-4.6);home.userData.name='Home';city.add(home);
 box(home,3.6,.18,3.1,0,.1,0,stone);box(home,2.85,1.25,2.3,0,.8,0,cream);box(home,1.75,.95,1.8,.35,1.9,-.15,cream);
 for(const [w,y,d,x,z] of [[3.2,1.48,2.6,0,0],[2.1,2.44,2.15,.35,-.15],[3.5,.2,2.9,0,0]])box(home,w,.09,d,x,y,z,trim);
 for(const x of [-.9,-.35,.55,.99]){box(home,.4,.78,.025,x,.92,1.17,amber);box(home,.025,.81,.035,x-.21,.92,1.2,brass);}
 box(home,1.1,.65,.025,.35,1.93,.77,amber);for(let i=0;i<7;i++)box(home,.022,.32,.022,-1.4+i*.45,1.7,1.28,trim);box(home,2.8,.025,.025,0,1.87,1.28,trim);
 for(let i=0;i<6;i++){box(home,.3,.19,.35,-1.23+i*.48,1.63,-1,stone);object(home,new T.IcosahedronGeometry(.2,1),leaves,-1.23+i*.48,1.9,-1);}
 lightPool(5.2,-3.1,'#ffb66b',3.8);
 const pinGroup=new T.Group();pinGroup.position.set(0,4.35,0);home.add(pinGroup);const pinMaterial=new T.MeshPhysicalMaterial({color:'#c986f7',emissive:'#934fc9',emissiveIntensity:.75,metalness:.32,roughness:.08,clearcoat:1,iridescence:1});
 const pinShape=new T.Shape();pinShape.moveTo(0,-.95);pinShape.bezierCurveTo(-.22,-.5,-.8,.08,-.8,.55);pinShape.bezierCurveTo(-.8,1.55,.8,1.55,.8,.55);pinShape.bezierCurveTo(.8,.08,.22,-.5,0,-.95);const hole=new T.Path();hole.absellipse(0,.58,.44,.5,0,Math.PI*2,true);pinShape.holes.push(hole);const pin=object(pinGroup,new T.ExtrudeGeometry(pinShape,{depth:.15,bevelEnabled:true,bevelSize:.07,bevelThickness:.06,bevelSegments:3,curveSegments:28}),pinMaterial,0,0,0);pin.rotation.y=-.12;
 // Metro viaduct crosses behind central route with physical clearance.
 for(let i=0;i<5;i++){box(city,.26,2.05,.36,1+i*3.2,1.04,1.5,stone,true);box(city,.8,.18,.6,1+i*3.2,2.02,1.5,stone,true);}
 box(city,14,.22,1.0,7,2.18,1.5,stone,true);for(const z of [1.18,1.82])box(city,14,.06,.035,7,2.37,z,trim,true);for(const z of [1,2])box(city,14,.2,.06,7,2.45,z,lilac,true);
 const train=new T.Group();city.add(train);const trainBody=physical('#877e9b',.26,.6);
 for(let k=0;k<4;k++){const carriage=new T.Group();carriage.position.set(k*1.7,2.62,1.5);train.add(carriage);box(carriage,1.55,.43,.65,0,.08,0,trainBody);box(carriage,1.58,.07,.69,0,.33,0,lilac);for(let i=0;i<6;i++)for(const side of [-1,1])box(carriage,.16,.16,.015,-.62+i*.25,.12,side*.332,amber);for(const side of [-1,1])box(carriage,1.5,.035,.025,0,-.07,side*.34,neon);for(const x of [-.48,.48])cylinder(carriage,.08,.08,.6,x,-.2,0,graphite,8).rotation.x=Math.PI/2;}
 // Organic tree canopies use clustered textured lobes, irregular branch silhouettes and varied color.
 const foliageCanvas=document.createElement('canvas');foliageCanvas.width=foliageCanvas.height=128;const fc=foliageCanvas.getContext('2d')!;fc.fillStyle='#82936c';fc.fillRect(0,0,128,128);for(let i=0;i<1500;i++){fc.fillStyle=`hsl(${75+random()*38} ${25+random()*20}% ${38+random()*23}%)`;fc.beginPath();fc.ellipse(random()*128,random()*128,1+random()*3,1+random()*2,random()*3,0,Math.PI*2);fc.fill();}const foliageTex=new T.CanvasTexture(foliageCanvas);foliageTex.colorSpace=T.SRGBColorSpace;
 const foliage=new T.MeshStandardMaterial({map:foliageTex,roughness:.9});const flowering=new T.MeshStandardMaterial({color:'#56365b',map:foliageTex,roughness:.9});
 const treeMatrices:T.Matrix4[]=[];const treeColors:T.Color[]=[];const trunkMatrices:T.Matrix4[]=[];const dummy=new T.Object3D();
 function tree(x:number,z:number,s:number,flower=false){dummy.position.set(x,.42*s,z);dummy.rotation.set(0,random()*Math.PI,0);dummy.scale.set(.08*s,.8*s,.08*s);dummy.updateMatrix();trunkMatrices.push(dummy.matrix.clone());for(let j=0;j<10;j++){const a=j*2.39996;const r=j===0?0:.2+random()*.35;dummy.position.set(x+Math.sin(a)*r*s,(.78+random()*.35)*s,z+Math.cos(a)*r*s);dummy.rotation.set(random(),random(),random());dummy.scale.set((.32+random()*.15)*s,(.3+random()*.2)*s,(.31+random()*.14)*s);dummy.updateMatrix();treeMatrices.push(dummy.matrix.clone());treeColors.push(new T.Color(flower?'#a769a8':['#56783a','#364e27','#69803a','#405a26'][Math.floor(random()*4)]));}}
 for(let i=0;i<100;i++){const x=(random()-.5)*29,z=(random()-.5)*24;if(nearRoad(x,z,1.3)||Math.hypot(x+5.5,z-5)<2.8||Math.hypot(x-5.2,z+4.6)<2.4)continue;tree(x,z,.65+random()*.8,i%5===0);}
 for(const [x,z]of [[-7.7,5.7],[-3.5,6.1],[3.2,-4],[7.1,-4.7],[-8,-5],[1,2],[8,1],[-6,1]])tree(x,z,1.15);
 const crowns=new T.InstancedMesh(new T.IcosahedronGeometry(1,2),foliage,treeMatrices.length);treeMatrices.forEach((m,i)=>{crowns.setMatrixAt(i,m);crowns.setColorAt(i,treeColors[i]);});crowns.castShadow=true;city.add(crowns);
 // Individually oriented curved leaves break up the canopy silhouette in real 3D.
 const leafGeo=new T.BufferGeometry();leafGeo.setAttribute('position',new T.Float32BufferAttribute([0,-.07,0,-.04,0,0,0,.035,.022,0,.035,.022,-.04,0,0,0,.09,0,0,.035,.022,0,.09,0,.04,0,0,0,.035,.022,.04,0,0,0,-.07,0],3));leafGeo.computeVertexNormals();
 const leafMaterial=new T.MeshStandardMaterial({color:'#a2bc69',roughness:.7,side:T.DoubleSide});
 const individualLeaves=new T.InstancedMesh(leafGeo,leafMaterial,treeMatrices.length*28);
 const center=new T.Vector3(),scale=new T.Vector3(),quaternion=new T.Quaternion();let li=0;
 treeMatrices.forEach((matrix,treeIndex)=>{matrix.decompose(center,quaternion,scale);for(let k=0;k<28;k++){const angle=random()*Math.PI*2,vertical=random()*2-1,radial=Math.sqrt(1-vertical*vertical);dummy.position.set(center.x+Math.cos(angle)*radial*scale.x,center.y+vertical*scale.y,center.z+Math.sin(angle)*radial*scale.z);dummy.rotation.set(random()*3,angle,random()*3);dummy.scale.setScalar(.6+random()*.7);dummy.updateMatrix();individualLeaves.setMatrixAt(li,dummy.matrix);individualLeaves.setColorAt(li,treeColors[treeIndex].clone().multiplyScalar(.9+random()*.5));li++}});city.add(individualLeaves);
 const trunks=new T.InstancedMesh(new T.CylinderGeometry(.55,.8,1,6),bark,trunkMatrices.length);trunkMatrices.forEach((m,i)=>trunks.setMatrixAt(i,m));city.add(trunks);
 // Street lights and warm pavement pools are geometrically separate from the interface.
 for(let i=0;i<20;i++){const p=roadCurve.getPointAt((i+.2)/21),t=roadCurve.getTangentAt((i+.2)/21),sgn=i%2?1:-1,x=p.x-t.z*1.15*sgn,z=p.z+t.x*1.15*sgn;cylinder(city,.023,.035,.95,x,.48,z,brass,8);box(city,.16,.06,.15,x,1,z,amber,true);lightPool(x,z,'#f8a348',1.8);}
 // Crossing stripes on a quiet secondary road.
 box(city,30,.012,.65,0,.006,8.2,physical('#211b29',.6),true);for(let i=0;i<8;i++)box(city,.12,.014,.55,-4+i*.23,.017,8.2,trim,true);
 // Consolidate repeated architectural pieces into a handful of material batches.
 batches.forEach((geometries,material)=>{const merged=mergeGeometries(geometries,false);if(merged){const o=new T.Mesh(merged,material);o.castShadow=true;o.receiveShadow=true;city.add(o);}geometries.forEach(g=>g.dispose());});
 city.userData.labels=[{name:"The Wok Company",position:new T.Vector3(-5.5,3.35,6)},{name:"Home",position:new T.Vector3(5.2,5.4,-4.6)}];
 const originalPinY=pinGroup.position.y;
 city.userData.animate=(time:number)=>{const travel=(time%22)/10;train.visible=travel<1;train.position.x=-7+travel*22;pinGroup.position.y=originalPinY+Math.sin(time*1.8)*.07;pinGroup.rotation.y=Math.sin(time*.5)*.12;};
 return city;
}



