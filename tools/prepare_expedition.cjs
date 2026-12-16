// Run at project root with Node 22+, @gltf-transform/core 4, meshoptimizer 1.3 and sharp.
const fs=require('node:fs'), sharp=require('sharp');
const {NodeIO}=require('@gltf-transform/core'), {MeshoptSimplifier:S}=require('meshoptimizer');
const io=new NodeIO(), dir='assets_data/investigation/expedition';
const specs={
 car:['Midnight',56000,1024],bike:['Harley',43000,1024],woman:['Model_2026',35000,1024],
 angel:['Praying',23500,1024],camera:['Cinema',18500,768],cell:['Forgotten'],rack:['Industrial',0,768],
 tree:['kurum',0,768],detector:['model_2026'],box:['Rustbound'],generator:['Rusty',0,768],
 portrait:['The_Withering',0,1024],medicine:['Weathered_Medic'],window:['Weathered_White',0,768],mask:['model_generate']
};
async function convert(key,[prefix,target,res=512]){
 const file=fs.readdirSync('assets 1712').find(n=>n.endsWith('.glb')&&n.startsWith('Meshy_AI_'+prefix)&&!n.includes('('));
 const doc=await io.read('assets 1712/'+file),root=doc.getRoot();
 const prim=root.listMeshes()[0].listPrimitives()[0];
 const tangent=prim.getAttribute('TANGENT');
 if(tangent)tangent.dispose();
 const pos=prim.getAttribute('POSITION').getArray(),idx=prim.getIndices();
 if(target){
   const [tri]=S.simplifyWithAttributes(new Uint32Array(idx.getArray()),pos,3,
     prim.getAttribute('NORMAL').getArray(),3,[.035,.035,.035],null,target*3,.04,['Prune']);
   const [map,n]=S.compactMesh(tri);
   for(const a of prim.listAttributes()){
     const stride=a.getElementSize(),old=a.getArray(),next=new old.constructor(n*stride);
     for(let i=0;i<map.length;i++)if(map[i]<n)for(let j=0;j<stride;j++)next[map[i]*stride+j]=old[i*stride+j];
     a.setArray(next);
   }
   idx.setArray(n<65535?new Uint16Array(tri):tri);
 }
 for(const tex of root.listTextures()){
   const color=root.listMaterials().some(m=>m.getBaseColorTexture()===tex);
   const size=color?res:Math.min(res,512);
   tex.setImage(await sharp(tex.getImage()).resize(size,size,{fit:'inside'}).jpeg({quality:color?88:82,chromaSubsampling:'4:4:4'}).toBuffer()).setMimeType('image/jpeg');
 }
 const dest=dir+'/'+key+'.glb';
 await io.write(dest,doc);
 console.log(key,idx.getCount()/3,Math.round(fs.statSync(dest).size/1024)+' KiB');
}
(async()=>{
 fs.mkdirSync(dir,{recursive:true});
 await S.ready;
 for(const [k,v] of Object.entries(specs))await convert(k,v);
})();
