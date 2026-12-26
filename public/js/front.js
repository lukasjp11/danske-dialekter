// A phone is a player, not the big screen.
if (!/[?&](tv|test)\b/.test(location.search) && matchMedia('(pointer: coarse) and (max-width: 600px), (pointer: coarse) and (max-height: 500px)').matches) location.replace('deltag.html');
