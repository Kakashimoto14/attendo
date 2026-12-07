import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const projectRoot = dirname(fileURLToPath(import.meta.url));
const pages = [
  'index',
  'dashboard',
  'archived',
  'class-detail',
  'attendance-sheet',
  'attendance-log',
  'settings',
  'reset-password',
  'verify-email',
  'student-email-verified',
  'review-information',
  'student'
];

const pwaMetadataPlugin = {
  name: 'attendo-pwa-metadata',
  transformIndexHtml(html, context) {
    const isStudentPage = /(^|\/)student\.html$/.test(context?.path || context?.filename || '');
    return [
      {
        tag: 'meta',
        attrs: {
          name: 'description',
          content: 'Manage class sections, attendance sessions, and student records with Attendo.'
        },
        injectTo: 'head'
      },
      {
        tag: 'meta',
        attrs: { name: 'theme-color', content: '#0878d1' },
        injectTo: 'head'
      },
      {
        tag: 'meta',
        attrs: { name: 'apple-mobile-web-app-capable', content: 'yes' },
        injectTo: 'head'
      },
      {
        tag: 'meta',
        attrs: { name: 'apple-mobile-web-app-title', content: isStudentPage ? 'Attendo Student' : 'Attendo' },
        injectTo: 'head'
      },
      {
        tag: 'link',
        attrs: { rel: 'manifest', href: isStudentPage ? '/student.webmanifest' : '/manifest.webmanifest' },
        injectTo: 'head'
      },
      {
        tag: 'link',
        attrs: { rel: 'icon', type: 'image/png', sizes: '192x192', href: '/icons/icon-192.png' },
        injectTo: 'head'
      },
      {
        tag: 'link',
        attrs: { rel: 'apple-touch-icon', sizes: '180x180', href: '/icons/icon-180.png' },
        injectTo: 'head'
      }
    ];
  }
};

export default defineConfig({
  plugins: [pwaMetadataPlugin],
  server: {
    watch: {
      ignored: [
        '**/student_mobile_app/build/**',
        '**/student_mobile_app/.dart_tool/**',
        '**/student_mobile_app/.flutter-plugins*'
      ]
    }
  },
  build: {
    rollupOptions: {
      input: Object.fromEntries(
        pages.map(page => [page, resolve(projectRoot, `${page}.html`)])
      )
    }
  }
});
