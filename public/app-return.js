// The last page of a login made for the phone app (server/auth.js): open the app at once. Browsers that only follow
// such a link after a tap keep the page's button.
const back = document.getElementById('back');
if (back) location.replace(back.href);
