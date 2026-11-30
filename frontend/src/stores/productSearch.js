import {defineStore} from 'pinia'
import {ref} from 'vue'
import {productosApi} from '../api/index.js'

export const useProductSearchStore=defineStore('product-search',()=>{
  const products=ref([]),loading=ref(false),error=ref(''),loadedAt=ref(0)
  let inFlight=null,generation=0,lastAttempt=0
  function setProducts(list){
    if(!Array.isArray(list))return
    products.value=list.slice();loadedAt.value=Date.now();error.value='';loading.value=false;generation++
  }
  async function load({force=false}={}){
    if(!force && loadedAt.value && Date.now()-loadedAt.value<60000)return true
    if(inFlight)return inFlight
    if(!force && error.value && Date.now()-lastAttempt<5000)return false
    loading.value=true;error.value='';lastAttempt=Date.now()
    const startedAt=generation
    inFlight=(async()=>{
      try{
        const {data}=await productosApi.listar()
        if(!Array.isArray(data))throw new Error('Invalid product list')
        if(generation===startedAt)setProducts(data)
        return true
      }catch{
        if(generation===startedAt)error.value='No pudimos cargar las sugerencias. Intenta nuevamente.'
        return false
      }finally{loading.value=false;inFlight=null}
    })()
    return inFlight
  }
  return {products,loading,error,loadedAt,setProducts,load}
})
