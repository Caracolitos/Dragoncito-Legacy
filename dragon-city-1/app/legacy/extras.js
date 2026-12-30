'use strict';
// Only the two bundled pages use this interface. No navigation or network access.
window.fetch=(url,init={})=>parent.legacyChildRequest(String(url),init.method||'GET',init.body||'');
