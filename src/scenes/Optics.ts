import * as T from 'three';

/** Original swept optical-glass geometry, with separate polished edges. */
export function makeRibbon(kind:'dish'|'heart') {
 const group=new T.Group();
 const points:T.Vector3[]=[];
 const count=180, sides=12;
 for(let i=0;i<=count;i++){
  const u=i/count, a=u*Math.PI*3.25-.65;
  if(kind==='dish')points.push(new T.Vector3(Math.sin(a)*(1.5+.15*Math.sin(u*4)),2.65-u*4.15,Math.cos(a)*.87));
  else points.push(new T.Vector3(Math.cos(a)*1.72,(u-.5)*2.8+Math.cos(a)*.40,Math.sin(a)*.78));
 }
 const curve=new T.CatmullRomCurve3(points), frames=curve.computeFrenetFrames(count,false);
 const positions:number[]=[],uvs:number[]=[],indices:number[]=[],colors:number[]=[];
 const color=new T.Color(), edgeA:T.Vector3[]=[],edgeB:T.Vector3[]=[];
 const palettes=['#ab84ed','#d4a2ff','#8ed8ff','#f5b0e8','#c0a5ed'];
 for(let i=0;i<=count;i++){
  const u=i/count,p=curve.getPointAt(u),twist=u*Math.PI*2.4;
  const n=frames.normals[i].clone().multiplyScalar(Math.cos(twist)).addScaledVector(frames.binormals[i],Math.sin(twist));
  const b=new T.Vector3().crossVectors(frames.tangents[i],n).normalize();
  const taper=Math.min(1,u/.07,(1-u)/.07),width=(.14+.065*Math.sin(u*Math.PI))*taper;
  edgeA.push(p.clone().addScaledVector(n,width));edgeB.push(p.clone().addScaledVector(n,-width));
  for(let j=0;j<=sides;j++){
   const a=j/sides*Math.PI*2,q=p.clone().addScaledVector(n,Math.cos(a)*width).addScaledVector(b,Math.sin(a)*width*.12);
   positions.push(q.x,q.y,q.z);uvs.push(u,j/sides);
   const k=(u*4+.3*Math.sin(a))%4;const c0=new T.Color(palettes[Math.floor(k)]),c1=new T.Color(palettes[Math.floor(k)+1]);color.copy(c0).lerp(c1,k%1);colors.push(color.r,color.g,color.b);
   if(i<count&&j<sides){const v=i*(sides+1)+j;indices.push(v,v+sides+1,v+1,v+1,v+sides+1,v+sides+2)}
  }
 }
 const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));geo.setAttribute('normal',new T.Float32BufferAttribute(new Float32Array(positions.length),3));geo.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));geo.setIndex(indices);geo.computeVertexNormals();
 const material=new T.MeshPhysicalMaterial({vertexColors:true,metalness:.18,roughness:.075,clearcoat:1,clearcoatRoughness:.06,transmission:.62,thickness:.12,ior:1.48,iridescence:1,iridescenceIOR:1.45,envMapIntensity:2.2,side:T.DoubleSide});
 material.onBeforeCompile=shader=>{shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
 float fresnel=pow(1.-abs(dot(normal,normalize(vViewPosition))),3.2);
 totalEmissiveRadiance+=fresnel*mix(vec3(.4,.65,1.),vec3(1.,.35,.8),.5+.5*sin(vViewPosition.y*3.))* .8;
 `)};
 group.add(new T.Mesh(geo,material));
 for(const [i,pts] of [edgeA,edgeB].entries()){
  const edge=new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts),180,.006,5,false),new T.MeshStandardMaterial({color:i?'#dcc3ff':'#aeeeff',emissive:i?'#a93fce':'#5d94d7',emissiveIntensity:1.3,metalness:.65,roughness:.1}));group.add(edge);
 }
 group.rotation.z=kind==='dish'?-.31:-.12;
 return group;
}

export function studioEnvironment(renderer:T.WebGLRenderer,kind:string){
 const studio=new T.Scene();studio.background=new T.Color('#100817');
 const add=(color:string,intensity:number,w:number,h:number,x:number,y:number,z:number)=>{
  const p=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({color:new T.Color(color).multiplyScalar(intensity),side:T.DoubleSide}));p.position.set(x,y,z);p.lookAt(0,.5,0);studio.add(p);
 };
 add('#fff0dc',4,2.2,6,-4,5,4);add('#ffffff',2.5,.4,7,3,3,5);
 add('#8edbff',3,.65,6,-5,1,-1);add('#a736ef',4,1.1,7,4,2,-4);
 add('#f87bce',2,.35,5,-2,0,-5);add('#ffffff',1.8,4,.4,0,6,1);
 const pmrem=new T.PMREMGenerator(renderer);const result=pmrem.fromScene(studio,kind==='city'?.10:.025);studio.traverse(o=>{if(o instanceof T.Mesh){o.geometry.dispose();(o.material as T.Material).dispose()}});pmrem.dispose();return result;
}
