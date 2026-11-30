<template>
  <div class="christmas-lights" data-christmas-decoration aria-hidden="true">
    <span v-for="light in 24" :key="light" class="christmas-light-socket">
      <i class="christmas-light" data-season-animate :style="{'--light-delay': `${-light * .47}s`}" />
    </span>
  </div>
</template>

<style scoped>
.christmas-lights{display:flex;height:16px;width:100%;overflow:hidden;pointer-events:none;background:#fffdfd}
.christmas-light-socket{position:relative;flex:1;height:16px;min-width:0}
.christmas-light-socket::before{content:'';position:absolute;inset:-5px 0 auto;height:10px;border-bottom:1px solid #a5b8a9;border-radius:0 0 50% 50%}
.christmas-light{position:absolute;left:50%;top:5px;width:5px;height:8px;border:1px solid currentColor;border-radius:2px 2px 4px 4px;background:currentColor;color:#c35c7d;transform:rotate(-15deg);animation:festive-light 5.5s ease-in-out infinite;animation-delay:var(--light-delay)}
.christmas-light::before{content:'';position:absolute;left:0;right:0;top:-3px;height:3px;background:#738b79;border-radius:1px}
.christmas-light-socket:nth-child(4n+2) .christmas-light{color:#4b8465;transform:rotate(13deg)}
.christmas-light-socket:nth-child(4n+3) .christmas-light{color:#d7a441;transform:rotate(-10deg)}
.christmas-light-socket:nth-child(4n) .christmas-light{color:#d690a5;transform:rotate(18deg)}
@keyframes festive-light{0%,100%{opacity:.6;box-shadow:0 1px 2px currentColor}50%{opacity:1;box-shadow:0 1px 7px currentColor}}
@media(max-width:600px){.christmas-light-socket:nth-child(even){display:none}.christmas-light{width:5px;height:7px}}
</style>
