import {useLayoutEffect,useRef,type ReactNode} from 'react';

type NavItem<T extends string>={label:T;icon?:ReactNode};

export function BottomNavigation<T extends string>({items,current,onSelect}:{
 items:readonly NavItem<T>[];
 current:T;
 onSelect:(next:T)=>void;
}){
 const nav=useRef<HTMLElement>(null);
 useLayoutEffect(()=>{
  const bar=nav.current;
  const shell=bar?.parentElement;
  if(!bar||!shell)return;
  function measure(){
   if(bar&&shell)shell.style.setProperty('--el-nav-height',Math.ceil(bar.getBoundingClientRect().height)+'px');
  }
  measure();
  window.addEventListener('resize',measure);
  const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(measure);
  observer?.observe(bar,{box:'border-box'});
  return ()=>{
   observer?.disconnect();
   window.removeEventListener('resize',measure);
   shell.style.removeProperty('--el-nav-height');
  };
 },[]);
 return <nav className="el-bottom-nav" aria-label="Main navigation" ref={nav}>
  <div className="row">{items.map(({label,icon})=><button key={label} type="button" aria-current={current===label?'page':undefined} onClick={()=>onSelect(label)}>
   {icon&&<span className="el-bottom-nav-icon" aria-hidden="true" inert>{icon}</span>}
   <span className="el-bottom-nav-label">{label}</span>
  </button>)}</div>
 </nav>;
}
