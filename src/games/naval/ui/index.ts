import type { GameController } from '../controller';
import { playerNameError } from '../../../player';
import { loadPlayerName, savePlayerName, saveString } from '../../../settings';
import { HULLS, ROOMS, SLOTS, MODULE_IDS, type ChartId, type Hull, type Order, type RoundReport, type DeckSlot, type Room, type ModuleId } from '../model';
import { chartKey, fleetIntel, nextStops, routeList, siteIntel, type ChartMode } from './chart';
import { fieldGuide } from './guide';
import { audioCheck, button, sheet, shipFor, siteName } from './kit';
import { awayCaptains, crewAndBuild, crewBounds, objectiveCards, plan, targetList } from './orders';
import { finalScreen, publicReport, revealGate, revealScreen, standings } from './reveal';
import { chartPicker, handoff, hullPicker, initialSetup, lobby, localNameFields, sealedWait, setupScreen, titleScreen } from './setup';
import { symbolBank } from './symbols';
import './base.css';
import './bridge.css';
import './chart.css';

type Panel = 'guide'|'menu'|'leave'|'intel'|'standings'|'last-report'|'chart-key'|'routes'|'site'|'crew-build'|'fire-target'|'away'|'objectives'|'local-names'|'hull'|'charts';
type FocusRef = {action:string;value?:string};

export function mountGame(root:HTMLElement,controller:GameController): () => void {
  const {game}=controller;
  const setup=initialSetup();
  let panel: Panel|null=null, inspectedSite=0;
  let draft: Order|null=null, draftKey='', chartMode:ChartMode='sail', boosting=false, zoomed=false, suggested=false;
  let reportTurn=0, step=0, timer=0, playing=false;
  let surface='', lastMarkup='', returnFocus:FocusRef|null=null, disposed=false;
  let hullSeat=0, moduleSlot:DeckSlot='fore', fireTarget:number|null=null;
  const seen=new Map<string,number>();
  root.innerHTML=`<div class="ll-game">${symbolBank()}<div class="ll-stage"></div></div>`;
  const stage=root.querySelector<HTMLElement>('.ll-stage')!;

  function seenKey(seat:number) { return 'last-light.seen.5.'+game.seed+'.'+controller.state.kind+'.'+seat; }
  function seenTurn(seat:number) {
    const key=seenKey(seat);
    if(!seen.has(key)) {
      let turn=0;
      try { turn=Number(localStorage.getItem(key) ?? 0) || 0; } catch { /* Some browsers deny storage. */ }
      seen.set(key,turn);
    }
    return seen.get(key)!;
  }
  function remember(report:RoundReport) {
    const seats=controller.state.kind==='local' ? game.ships.map(s=>s.slot) : [controller.state.seat ?? 0];
    for(const seat of seats) {
      const key=seenKey(seat); seen.set(key,report.turn);
      try { localStorage.setItem(key,String(report.turn)); } catch { /* The in-memory receipt still applies. */ }
    }
  }
  function stopPlayback() { window.clearTimeout(timer); timer=0; playing=false; }
  function queueBeat() {
    if(!playing || step>=5 || timer) return;
    timer=window.setTimeout(()=>{
      timer=0; if(disposed) return;
      step++;
      if(step>=5) playing=false;
      render();
      queueBeat();
    }, 1150);
  }
  function startPlayback(report:RoundReport) {
    stopPlayback(); reportTurn=report.turn;
    const reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    step=reduce ? 5 : 0; playing=!reduce; queueBeat();
  }
  function ensureDraft(seat:number) {
    const key=[game.seed,game.turn,seat].join('/');
    if(draftKey!==key || !draft) {
      draftKey=key; draft=game.idle(seat); chartMode='sail'; boosting=false; zoomed=false; suggested=false;
    }
    return draft;
  }
  function focusRef(element:Element|null): FocusRef|null {
    if(!(element instanceof HTMLElement) || !element.dataset.act) return null;
    return {action:element.dataset.act,value:element.dataset.value};
  }
  function restoreFocus(ref:FocusRef|null, scope:ParentNode=stage) {
    if(!ref) return;
    const selector=`[data-act="${CSS.escape(ref.action)}"]`+(ref.value===undefined?'':`[data-value="${CSS.escape(ref.value)}"]`);
    scope.querySelector<HTMLElement>(selector)?.focus({preventScroll:true});
  }
  function toggleSheet(next:Panel|null, trigger?:HTMLElement) {
    if(!panel && next && trigger) returnFocus=focusRef(trigger);
    panel=next;
  }
  function menu(): string {
    const state=controller.state, active=Boolean(game.ships.length);
    return `<div class="ll-menu-list">${button('guide','How to play',{style:'ll-choice',glyph:'book',end:'arrow'})}
    ${audioCheck('ll-choice', true)}
    ${active && (state.kind==='host' || state.kind==='crew') ? '<p class="ll-menu-note">Audio check disconnects this phone. Return to Nearby phones to resume or rejoin.</p>' : ''}
    ${active ? button('standings','Fleet standings',{style:'ll-choice',glyph:'trophy',end:'arrow'}):''}
    ${game.reports.length ? button('last-report','Last round log',{style:'ll-choice',glyph:'log',end:'arrow'}):''}
    ${active && state.kind==='host' && !game.done ? button('away','An absent captain',{style:'ll-choice',glyph:'crew',end:'arrow'}):''}
    ${state.kind==='crew' ? button('sync','Request update',{style:'ll-choice',glyph:'link',disabled:state.busy}):''}
    ${button('leave','Leave this voyage',{style:'ll-choice',glyph:'back',end:'arrow'})}</div>`;
  }
  function panelMarkup(seat:number|null):string {
    const latest=game.reports.at(-1);
    switch(panel) {
      case 'hull': return sheet('Choose a flagship',hullPicker(setup.hulls[hullSeat]));
      case 'charts': return sheet('Choose charts',chartPicker(setup));
      case 'guide': return sheet('How to play',fieldGuide(),true);
      case 'local-names': return sheet('Player names',localNameFields(setup));
      case 'menu': return sheet('Voyage menu',menu());
      case 'leave': return sheet('Leave this voyage?',`<p class="ll-intro">${controller.state.kind==='crew' ? 'This phone will disconnect from the table.' : 'The current voyage on this phone will end.'}</p>
        ${button('close-sheet','Keep playing',{style:'ll-primary ll-full'})}${button('new-game','Leave voyage',{style:'ll-secondary ll-full'})}`);
      case 'standings': return sheet('Fleet standings',standings(game));
      case 'last-report': return latest ? sheet('Round log',publicReport(game,latest),true) : '';
      case 'chart-key': return sheet('Chart key',chartKey(game));
      case 'objectives': return sheet('Objective cards',objectiveCards(game));
      case 'away': return sheet('An absent captain',awayCaptains(controller));
      case 'intel': return seat!==null ? sheet('Ship intel',fleetIntel(game,seat)) : '';
      case 'site': return seat!==null ? sheet(siteName(game,inspectedSite),siteIntel(game,seat,inspectedSite)) : '';
      case 'fire-target': return seat!==null && draft ? sheet('Fire control',targetList(game,seat,draft,fireTarget)) : '';
      case 'crew-build': return seat!==null && draft ? sheet('Crew & build',crewAndBuild(game,seat,draft,moduleSlot)) : '';
      case 'routes': return seat!==null && draft ? sheet('Available routes',routeList(game,seat,draft,boosting)) : '';
      default: return '';
    }
  }
  function render() {
    if(disposed) return;
    const state=controller.state, seat=state.seat, latest=game.reports.at(-1);
    const receiptSeat=seat ?? 0;
    let scene:string, html:string;
    if(state.kind==='setup') {
      scene=setup.page; html=setup.page==='title' ? titleScreen() : setupScreen(setup,controller);
    } else if(!game.ships.length) {
      scene='lobby'; html=lobby(setup,controller);
    } else if(latest && latest.turn>seenTurn(receiptSeat)) {
      if(reportTurn!==latest.turn && state.kind!=='local') startPlayback(latest);
      scene=reportTurn===latest.turn ? 'reveal' : 'reveal-gate';
      html=scene==='reveal' ? revealScreen(game,latest,step) : revealGate(latest,game);
    } else if(game.done) {
      scene='finish'; html=finalScreen(game);
    } else if(state.handoff && seat!==null) {
      scene='handoff'; html=handoff(controller);
    } else if(seat===null || state.locked.includes(seat)) {
      scene='wait'; html=sealedWait(controller);
    } else {
      scene='plan'; html=plan(controller,seat,ensureDraft(seat),boosting,chartMode,suggested,zoomed);
    }
    const id=[scene,game.seed,game.turn,seat].join('/');
    const changed=surface!==id;
    if(changed) { panel=null; returnFocus=null; }
    const markup=html+panelMarkup(seat);
    if(markup===lastMarkup && !changed) return;
    const previousFocus=focusRef(document.activeElement);
    const oldDialog=stage.querySelector<HTMLDialogElement>('dialog');
    const wasModal=Boolean(oldDialog);
    const sheetScroll=oldDialog?.scrollTop ?? 0;
    const previousName=document.activeElement instanceof HTMLInputElement && document.activeElement.hasAttribute('data-name-input');
    const selection=previousName ? (document.activeElement as HTMLInputElement).selectionStart : null;
    const initial=!surface; surface=id; lastMarkup=markup;
    const oldMap=stage.querySelector<HTMLElement>('.ll-zoomed');
    const oldPan=oldMap ? {x:oldMap.scrollLeft,y:oldMap.scrollTop} : null;
    stage.innerHTML=markup;
    const newMap=stage.querySelector<HTMLElement>('.ll-zoomed');
    if(newMap && seat!==null) {
      const origin=newMap.querySelector<HTMLElement>('.ll-node-origin')!;
      const plane=origin.offsetParent as HTMLElement;
      newMap.scrollLeft=oldPan && !changed ? oldPan.x : plane.offsetLeft+origin.offsetLeft-newMap.clientWidth/2;
      newMap.scrollTop=oldPan && !changed ? oldPan.y : plane.offsetTop+origin.offsetTop-newMap.clientHeight/2;
    }
    const dialog=stage.querySelector<HTMLDialogElement>('dialog');
    if(dialog) {
      dialog.showModal();
      if(wasModal) { dialog.scrollTop=sheetScroll; restoreFocus(previousFocus,dialog); }
    } else if(changed) {
      window.scrollTo(0,0);
      if(!initial) stage.querySelector<HTMLElement>('h1')?.focus({preventScroll:true});
    } else if(wasModal) { restoreFocus(returnFocus); returnFocus=null; }
    else if(previousName) {
      const input=stage.querySelector<HTMLInputElement>('[data-name-input]'); input?.focus({preventScroll:true});
      if(selection!==null) input?.setSelectionRange(selection,selection);
    } else restoreFocus(previousFocus);
  }
  function plot(id:number) {
    const seat=controller.state.seat;
    if(seat===null || !draft) return;
    const second=boosting && draft.path.length===1;
    if(nextStops(game,seat,draft,boosting).includes(id)) {
      draft={...draft,path:second ? [draft.path[0],id] : [id]};
      suggested=false; chartMode='sail'; panel=null; return;
    }
    if(id===shipFor(game,seat).site) {
      draft={...draft,path:[]}; boosting=false; suggested=false; panel=null; return;
    }
    inspectedSite=id; panel='site';
  }
  function handleClick(event:Event) {
    const element=event.target;
    if(!(element instanceof Element)) return;
    if(element instanceof HTMLDialogElement && event instanceof MouseEvent) {
      const r=element.getBoundingClientRect();
      if(event.clientX<r.left || event.clientX>r.right || event.clientY<r.top || event.clientY>r.bottom) {
        panel=null; render(); return;
      }
    }
    const trigger=element.closest<HTMLElement>('button[data-act]');
    if(!trigger || !stage.contains(trigger) || trigger instanceof HTMLButtonElement && trigger.disabled) return;
    const action=trigger.dataset.act, value=trigger.dataset.value ?? '', n=Number(value), state=controller.state, seat=state.seat;
    const options=()=>({campaign:setup.campaign,bonusSeats:[...setup.bonus],hulls:setup.hulls,chartId:setup.chartId,course:setup.course});
    switch(action) {
      case 'setup': setup.page='setup'; break;
      case 'title': setup.page='title'; break;
      case 'mode': setup.mode=value==='acoustic'?'acoustic':'local'; break;
      case 'role': setup.role=value==='crew'?'crew':'host'; break;
      case 'pick-hull': hullSeat=n; toggleSheet('hull',trigger); break;
      case 'hull': if(HULLS.includes(value as Hull)) setup.hulls[hullSeat]=value as Hull; panel=null; break;
      case 'charts': toggleSheet('charts',trigger); break;
      case 'draw-charts': setup.course=[]; break;
      case 'choose-chart': {
        const id=value as ChartId;
        if(!setup.campaign) {setup.chartId=id;panel=null;}
        else if(setup.course.includes(id)) setup.course=setup.course.filter(c=>c!==id);
        else setup.course=[...(setup.course.length===2?[]:setup.course),id];
        break;
      }
      case 'duration': setup.campaign=value==='campaign'; break;
      case 'bonus': if(setup.bonus.has(n)) setup.bonus.delete(n); else setup.bonus.add(n); break;
      case 'local-names': toggleSheet('local-names',trigger); break;
      case 'save-names': {
        const fields=Array.from(stage.querySelectorAll<HTMLInputElement>('[data-seat-name]'));
        for(const field of fields) {
          field.setCustomValidity(playerNameError(field.value));
          if(!field.reportValidity()) return;
        }
        for(const field of fields) {
          const slot=Number(field.dataset.seatName);
          setup.localNames[slot]=field.value.trim();
          saveString('last-light.local-name.'+slot,setup.localNames[slot]);
        }
        panel=null;
        break;
      }
      case 'start-local': controller.local(options(),setup.localNames); break;
      case 'host-table': case 'join-table': case 'resume-host': {
        const input=stage.querySelector<HTMLInputElement>('[data-name-input]')!;
        input.setCustomValidity(playerNameError(setup.name));
        if(!input.reportValidity()) break;
        if(action==='resume-host') void controller.resumeHost(setup.name);
        else if(action==='host-table') void controller.host(setup.name,setup.hulls[0]);
        else void controller.join(setup.name,setup.hulls[0]);
        break;
      }
      case 'start-host': controller.start(options()); break;
      case 'sync': panel=null; void controller.requestUpdate(); break;
      case 'ready': controller.ready(); break;
      case 'stand-in': panel=null; controller.standIn(n); break;
      case 'new-game':
        stopPlayback(); reportTurn=0; draftKey=''; draft=null; panel=null;
        Object.assign(setup,initialSetup()); void controller.restart(); break;
      case 'close-sheet': panel=null; break;
      case 'menu': case 'guide': case 'leave': case 'standings': case 'intel': case 'last-report':
      case 'chart-key': case 'objectives': case 'routes': case 'crew-build': case 'away':
        toggleSheet(action,trigger); break;
      case 'chart-zoom': zoomed=!zoomed; break;
      case 'chart-mode': chartMode=value==='inspect'?'inspect':'sail'; break;
      case 'site':
        if(chartMode==='inspect') { inspectedSite=n; toggleSheet('site',trigger); }
        else { returnFocus=focusRef(trigger); plot(n); }
        break;
      case 'route-choice': plot(n); break;
      case 'stay':
        if(draft) { draft={...draft,path:[]}; boosting=false; suggested=false; chartMode='sail'; panel=null; } break;
      case 'boost':
        if(draft) { boosting=!boosting; suggested=false; chartMode='sail';
          if(!boosting) draft={...draft,path:draft.path.slice(0,1)};
        } break;
      case 'suggest':
        if(seat!==null) { draft=game.suggest(seat); boosting=draft.path.length===2; suggested=true; chartMode='sail'; } break;
      case 'lift': if(draft) {draft={...draft,lift:!draft.lift};suggested=false;} break;
      case 'fire-target': if(draft){fireTarget=draft.fire?.target??null;toggleSheet('fire-target',trigger);} break;
      case 'target': fireTarget=n; break;
      case 'aim-room': if(draft && fireTarget!==null && ROOMS.includes(value as Room)) {
        draft={...draft,fire:{target:fireTarget,room:value as Room}}; suggested=false; panel=null;
      } break;
      case 'hold-fire': if(draft){draft={...draft,fire:null};suggested=false;panel=null;}break;
      case 'module-slot': if(SLOTS.includes(value as DeckSlot)) moduleSlot=value as DeckSlot;break;
      case 'fit-module': if(draft && MODULE_IDS.includes(value as ModuleId)) {draft={...draft,build:{slot:moduleSlot,module:value as ModuleId}};suggested=false;} break;
      case 'shore':
        if(draft && seat!==null) { const bounds=crewBounds(game,seat,draft);
          const count=Math.max(0,Math.min(bounds.max,bounds.count+n));
          if(bounds.eligible) draft={...draft,shore:count===bounds.shore?null:count};
          suggested=false;
        } break;
      case 'build':
        if(draft && (value==='none'||value==='bot')) { draft={...draft,build:value}; suggested=false; } break;
      case 'seal':
        if(draft && seat!==null && game.preview(seat,draft).legal) void controller.submit({...draft,path:[...draft.path]}); break;
      case 'reveal': { const r=game.reports.at(-1); if(r) startPlayback(r); break; }
      case 'skip-reveal': stopPlayback(); step=5; break;
      case 'report-step': stopPlayback(); step=n; break;
      case 'dismiss-report':
        {const r=game.reports.at(-1); if(r) remember(r); stopPlayback(); break;}
    }
    render();
  }
  function handleInput(event:Event) {
    const target=event.target;
    if(target instanceof HTMLInputElement && target.hasAttribute('data-name-input')) {
      setup.name=target.value;
      target.setCustomValidity(playerNameError(setup.name));
      savePlayerName(setup.name);
    }
  }
  function refreshPreferences() {
    if(controller.state.kind!=='setup') return;
    if(!stage.querySelector('[data-name-input]:focus')) setup.name=loadPlayerName();
    render();
  }
  function cancel(event:Event) {
    if(event.target instanceof HTMLDialogElement) { event.preventDefault(); panel=null; render(); }
  }
  stage.addEventListener('click',handleClick);
  stage.addEventListener('input',handleInput);
  stage.addEventListener('cancel',cancel,true);
  window.addEventListener('storage',refreshPreferences);
  controller.onChange=render; render();
  return ()=>{
    disposed=true; stopPlayback();
    window.removeEventListener('storage',refreshPreferences);
    if(controller.onChange===render) controller.onChange=null;
    stage.removeEventListener('click',handleClick); stage.removeEventListener('input',handleInput); stage.removeEventListener('cancel',cancel,true);
    root.replaceChildren();
  };
}
