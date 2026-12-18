import {linkLabelRenderer} from './src/link-label-renderer.mjs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import {tableRenderer} from './src/table-renderer.mjs';
import {stablePenRenderer} from './scripts/stable-pen-renderer.mjs';
export default defineConfig({ plugins: [linkLabelRenderer() as any,tableRenderer() as any,stablePenRenderer() as any,react()], cacheDir: '.cache/vite',build:{target:'chrome79',cssTarget:'chrome61',manifest:true} });
