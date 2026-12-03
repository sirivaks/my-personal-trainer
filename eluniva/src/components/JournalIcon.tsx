import type {ReactNode} from 'react';

type JournalIconName='Calendar'|'ChevronRight'|'Home'|'Fitness'|'Nutrition'|'Progress'|'More';
const shapes:Record<JournalIconName,ReactNode>={
 Calendar:<><rect x="3.5" y="5.5" width="17" height="15" rx="2"/><path d="M7.5 3.5v4m9-4v4m-13 3h17"/></>,
 ChevronRight:<path d="m9 6 6 6-6 6"/>,
 Home:<path d="M3.5 11 12 4l8.5 7v8a1 1 0 0 1-1 1h-4.75v-6h-5.5v6H4.5a1 1 0 0 1-1-1z"/>,
 Fitness:<><path d="M7.5 12h9M3 10v4m18-4v4"/><rect x="4.5" y="7.5" width="3" height="9" rx="1"/><rect x="16.5" y="7.5" width="3" height="9" rx="1"/></>,
 Nutrition:<><path d="M3.5 11.5h17c0 4-2.8 7.2-6.5 8h-4c-3.7-.8-6.5-4-6.5-8Zm6.5 8v1h4v-1M8 8c0-1.5 1.5-2 1.5-3.5M13.5 8c0-1.5 1.5-2 1.5-3.5"/></>,
 Progress:<><path d="M4 5v14h16M7 15l4-4 3.25 2 5.25-6"/></>,
 More:<><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></>,
};
export function JournalIcon({name}:{name:JournalIconName}){
 return <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{shapes[name]}</svg>;
}
