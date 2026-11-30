import {defineStore} from 'pinia'
import {ref,computed} from 'vue'
import {defaultOperations} from '../constants/storeOperations.js'
export const useStoreConfig=defineStore('store-config',()=>{
  const site=ref({})
  const now=ref(Date.now())
  let serverOffset=0
  const operations=computed(()=>({...defaultOperations,...site.value.operations}))
  const christmasActive=computed(()=>operations.value.christmas_enabled===true && now.value<Date.parse(operations.value.christmas_ends_at))
  function tick(){now.value=Date.now()+serverOffset}
  function setSite(settings){
    const serverTime=Date.parse(settings?.season?.server_now)
    if(Number.isFinite(serverTime))serverOffset=serverTime-Date.now()
    site.value=settings || {};tick()
  }
  return {site,operations,christmasActive,setSite,tick}
})
