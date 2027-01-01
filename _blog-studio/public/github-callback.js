const q=new URLSearchParams(location.search);
const payload={type:'blogstudio-github',code:q.get('code'),state:q.get('state'),error:q.get('error')};
history.replaceState(null,'',location.pathname);
if(window.opener){window.opener.postMessage(payload,location.origin);document.getElementById('callback-status').textContent='You may close this window and return to BlogStudio.';window.close()}else document.getElementById('callback-status').textContent='Return to BlogStudio and connect GitHub again.';
