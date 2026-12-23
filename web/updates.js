'use strict';
(()=>{
  const api=()=>window.pywebview?.api;
  let busy=false;
  async function check(expected){
    if(busy)return;
    const status=$('#updateStatus'),button=$('#updateCheck');
    if(!status||!button)return;
    busy=true;button.disabled=true;
    status.textContent=expected?'Downloading and verifying the Windows build…':'Checking main on GitHub…';
    try{
      const data=await api().saga_update(expected||null);
      if(!status.isConnected)return;
      if(data.error){status.textContent=data.error;return}
      if(data.restart){status.textContent='Restarting Saga…';return}
      if(!data.available){status.textContent='Up to date · '+data.head.slice(0,8);return}
      status.textContent='Installed: '+(data.installed||data.version)+' → main: '+data.head.slice(0,8)+' · '+data.mb+' MB. Playback will stop when Saga restarts.';
      const install=document.createElement('button');
      install.className='primary';install.textContent='Install & restart';
      install.onclick=()=>check(data.head);
      status.append(document.createElement('br'),install);
    }catch{status.textContent='Could not reach the desktop updater. Reopen Saga and try again.'}
    finally{button.disabled=false;busy=false}
  }
  document.addEventListener('click',e=>{
    if(!e.target.closest('#sagaUpdates'))return;
    modal(`<h2>Saga updates</h2><p>Windows · main branch</p>
      <p>For private repository access, sign in once with GitHub CLI using <code>gh auth login</code>.</p>
      <p id="updateStatus" role="status"></p><button class="chip" id="updateCheck">Check for updates</button>`);
    $('#updateCheck').onclick=()=>check();
    check();
  });
})();
