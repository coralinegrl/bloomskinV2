import {defineStore} from 'pinia'
import {ref,computed} from 'vue'
import {defaultOperations} from '../constants/storeOperations.js'
export const useStoreConfig=defineStore('store-config',()=>{
  const site=ref({})
  const now=ref(Date.now())
  const christmasMotionPaused=ref(readMotionPreference())
  let serverOffset=0
  const operations=computed(()=>({...defaultOperations,...site.value.operations}))
  const christmasActive=computed(()=>operations.value.christmas_enabled===true && now.value<Date.parse(operations.value.christmas_ends_at))
  function tick(){now.value=Date.now()+serverOffset}
  function toggleChristmasMotion(){
    christmasMotionPaused.value=!christmasMotionPaused.value
    try{localStorage.setItem('bs_christmas_motion_paused',String(christmasMotionPaused.value))}catch{/* Motion controls work even without storage. */}
  }
  function setSite(settings){
    const serverTime=Date.parse(settings?.season?.server_now)
    if(Number.isFinite(serverTime))serverOffset=serverTime-Date.now()
    site.value=settings || {};tick()
  }
  return {site,operations,now,christmasActive,christmasMotionPaused,toggleChristmasMotion,setSite,tick}
})
function readMotionPreference(){try{return localStorage.getItem('bs_christmas_motion_paused')==='true'}catch{return false}}
