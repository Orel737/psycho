// Run after grove.py (atlas and model). Asset pipeline dependencies:
// @gltf-transform/{core,functions,extensions}, meshoptimizer and sharp.
const {NodeIO}=require('@gltf-transform/core')
const {EXTTextureWebP}=require('@gltf-transform/extensions')
const {compactPrimitive,prune}=require('@gltf-transform/functions')
const {MeshoptSimplifier:simplifier}=require('meshoptimizer')

// Use the same libvips binary as glTF Transform on Windows.
const fs=require('fs')
const sharp=require('module').createRequire(require.resolve('ndarray-pixels'))('sharp')
const src='output/Impala/grove/',dst='assets_data/investigation/expedition/impala-1967/grove/'
async function build(){
  fs.mkdirSync(dst,{recursive:true})
  const io=new NodeIO().registerExtensions([EXTTextureWebP])
  const doc=await io.read(src+'Woodland.glb')
  await simplifier.ready
  for(const n of doc.getRoot().listNodes()){
    if(!n.getName().endsWith('_Stem'))continue
    const p=n.getMesh().listPrimitives()[0],a=p.getIndices(),count=a.getCount()/3
    const [idx]=simplifier.simplify(a.getArray(),p.getAttribute('POSITION').getArray(),3,
      Math.min(2200,count)*3,.004,['Permissive'])
    a.setArray(idx)
    compactPrimitive(p)
    const pos=p.getAttribute('POSITION').getArray()
    let base=1
    for(let i=1;i<pos.length;i+=3)base=Math.min(base,pos[i])
    if(base>.01)throw Error(n.getName()+' floating base '+base)
    console.log(n.getName(),base,count,'->',idx.length/3)
  }
  await doc.transform(prune())
  doc.createExtension(EXTTextureWebP).setRequired(true)
  for(const texture of doc.getRoot().listTextures()){
    const bytes=await sharp(Buffer.from(texture.getImage()),{ignoreIcc:true}).resize(768,768,{fit:'inside'})
      .webp({quality:85,alphaQuality:92}).toBuffer()
    texture.setMimeType('image/webp').setImage(bytes)
  }
  await io.write(dst+'Woodland.glb',doc)
  await sharp(src+'Grove.png').webp({quality:87,alphaQuality:95}).toFile(dst+'Grove.webp')
}
build().catch(e=>{console.error(e);process.exitCode=1})
