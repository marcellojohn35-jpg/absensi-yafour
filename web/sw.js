self.addEventListener('push',event=>{
 event.waitUntil(self.registration.showNotification('Absensi Yafour — demo',{body:'Ada pembaruan kehadiran atau pesan uji. Buka aplikasi untuk melihat.',icon:'/icon-192.png',tag:'yafour-attendance'}))
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 event.waitUntil((async()=>{const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});for(const client of clients){if(new URL(client.url).origin===self.location.origin){await client.focus();return}}await self.clients.openWindow('/#parent')})())
});
