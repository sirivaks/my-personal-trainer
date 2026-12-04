import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig(({mode})=>({plugins:[react()],base:'./',server:{host:'127.0.0.1',strictPort:true},define:{__ELUNIVA_TEST__:JSON.stringify(mode==='eluniva-test' || mode==='test')}}));
