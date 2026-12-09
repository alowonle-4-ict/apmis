# PWA setup

The web app has a web manifest, SVG install icon, theme colors and a service worker. The service worker caches only the public offline shell and static assets. It does not cache API responses, authenticated pages, uploads, payments or student records.

After deploying an update, the service worker activates and refreshes the app shell on the next navigation. Browser install prompts vary by platform; users can also install from the browser menu. Protected operations remain online-only.
