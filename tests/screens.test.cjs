// Render first-pass JSX against inert host components. Native effects are tested separately on Android.
const test = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const vm = require('node:vm');
const { preferences, modes, policy, skins } = require('../.test-build/utils/preferences');

const fixture = { id:'one', title:'Example', artist:'Demo', artwork:'', duration:25, url:'' };
const lists=[{id:'liked',name:'Liked Songs',songs:[fixture]}];
const no=()=>{};
let p=preferences({});
let updates=[];
const usePrefs=()=>({p,device:{route:'Speaker',online:true,battery:35},runtime:policy(p,35,false),
  update:patch=>updates.push(patch),heard:[],pulse:no,active:true,timer:0});
const usePlayer=()=>({activeSong:fixture,activePlaylist:[fixture],waiting:[],skipped:0,isPlaying:true,skip:no,playSong:no,togglePlay:no});
const react={
  createElement:(type,props,...children)=>({type,props:{...props,children}}),
  Fragment:'Fragment',useEffect:no,useRef:current=>({current}),useMemo:fn=>fn(),useCallback:fn=>fn,
  useState:init=>[typeof init==='function'?init():init,no],memo:fn=>fn
};
class AnimatedValue { interpolate(){return this;} }
const reactNative={
  StyleSheet:{create:x=>x,absoluteFill:{}},Dimensions:{get:()=>({width:360,height:760})},
  Animated:{Value:AnimatedValue,add:no,View:'AnimatedView',Image:'AnimatedImage'},
  PanResponder:{create:handlers=>({panHandlers:handlers})},Platform:{OS:'android'},
  ...Object.fromEntries(['Image','View','Text','TouchableOpacity','Pressable','ScrollView','Switch','Modal',
    'FlatList','TextInput','ActivityIndicator'].map(x=>[x,x])),
};
const modules={
  react,'react-native':reactNative,'@expo/vector-icons':{Ionicons:'Icon'},
  '@react-native-community/slider':'Slider','@react-native-async-storage/async-storage':{},
  '@rntp/player':{getQueue:()=>[],getPlaybackState:()=>'Ready',getSleepTimer:()=>null,RepeatMode:{Off:'off'}},
  'expo-linear-gradient':{LinearGradient:'Gradient'},
  '../contexts/Preferences':{usePrefs},'../contexts/PlayerContext':{usePlayer},
  '../services/MusicService':{},'../services/testTracks':{practiceEnabled:false},'../theme':{Theme:{colors:{}}},
};
for (const path of ['utils/search','utils/spotify','utils/preferences','utils/discovery','utils/taps','utils/words','utils/backup',
  'utils/timeFormat','utils/playerGesture','utils/testClip','services/LibraryStore']){
  modules['../'+path]=require('../.test-build/'+path);
}
function component(path) {
  const source=fs.readFileSync(require.resolve('../src/'+path+'.tsx'),'utf8');
  const js=ts.transpileModule(source,{compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.React,
    target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
  const exports={};
  vm.runInNewContext(js,{exports,require:key=>{
    if(!(key in modules))throw Error('Missing module '+key);
    return modules[key];
  }});
  modules['../'+path]=exports;
  modules['./'+path.split('/').at(-1)]=exports;
  return exports;
}
const {Settings}=component('components/Settings');
component('components/SwipeRow');
component('components/MusicUI');
const {UpNext}=component('components/UpNext');
component('components/SpotifyImport');
const {LibraryScreen}=component('screens/LibraryScreen');
component('components/SleepTimer');
component('components/Artwork');
const {SpicyLyrics}=component('components/SpicyLyrics');
const {ListeningHome}=component('screens/ListeningHome');
const {FullScreenPlayer}=component('screens/FullScreenPlayer');
const {SearchScreen}=component('screens/SearchScreen');
function render(tree, result={text:[],nodes:[]}) {
  if(Array.isArray(tree)){tree.forEach(x=>render(x,result));return result;}
  if(typeof tree==='string'||typeof tree==='number'){result.text.push(String(tree));return result;}
  if(!tree)return result;
  if(typeof tree.type==='function')return render(tree.type(tree.props),result);
  assert.ok(tree.type,'missing component');
  result.nodes.push(tree);
  if(tree.type==='FlatList')tree.props.data.forEach((item,index)=>render(tree.props.renderItem({item,index}),result));
  return render(tree.props.children,result);
}
for(const page of ['Settings','Modes','Sound','Display','Gestures','Discovery','Performance','Library & privacy','Diagnostics']){
  test('settings first render · '+page,()=>{
    p=preferences({});
    const view=render(Settings({page,lists,open:no,replace:no,repair:no}));
    assert.ok(view.text.includes(page));
    if(page==='Sound')assert.equal(view.nodes.filter(n=>n.type==='Slider').length,14);
    if(page==='Performance'){
      updates=[];
      view.nodes.find(n=>n.props.accessibilityLabel==='Data saver').props.onValueChange(true);
      assert.equal(updates[0].dataSaver,true);
    }
  });
}
for(const mode of modes){
  test('home first render · '+mode,()=>{
    p=preferences({mode});
    const view=render(ListeningHome({lists,accent:p.accent,search:no,settings:no,expand:no,open:no}));
    assert.ok(view.text.includes('Example'));
    assert.ok(view.text.includes(mode));
  });
}
for(const skin of skins){
  test('player first render · '+skin,()=>{
    p=preferences({skin});
    const view=render(FullScreenPlayer({visible:true,onClose:no,accentColor:p.accent,isLiked:false,onToggleLike:no}));
    assert.ok(view.text.includes('Example'));
    assert.ok(view.nodes.find(x=>x.props.accessibilityLabel==='Player tools'));
  });
}
test('Android search does not offer test audio',()=>{
  const view=render(SearchScreen({recent:[],songs:[],searchQuery:'',accentColor:p.accent}));
  assert.ok(!view.text.includes('Test playback controls'));
});
test('active word is highlighted and taps account for the per-song offset',()=>{
  p=preferences({offsets:{one:0.5}});
  let seek=null;
  const view=render(SpicyLyrics({activeSong:fixture,lyrics:[{time:1,text:'<00:01.00>Test <00:02.00>word'}],
    lyricsLoading:false,position:2.6,isPlaying:true,onSeek:n=>{seek=n;},accentColor:p.accent}));
  const current=view.nodes.find(n=>n.props.style?.textDecorationLine==='underline');
  assert.equal(current.props.children[0],'word');
  current.props.onPress();
  assert.equal(seek,2.5);
});
test('artist filter renders artist suggestions and matching tracks',()=>{
  const view=render(SearchScreen({recent:[],songs:[fixture],local:[],mode:'Artists',searchQuery:'Demo',accentColor:'#ff3355'}));
  assert.ok(view.text.includes('Example'));
  assert.ok(view.text.includes('Artists'));
  assert.ok(view.text.includes('Demo'));
});
test('typo suggestion tap replaces only the mistyped word',()=>{
  let value;
  const view=render(SearchScreen({recent:[],songs:[],searchQuery:'starbiy',accentColor:'#ff3355',setSearchQuery:t=>value=t}));
  assert.ok(view.text.includes('Starboy'));
  const button=view.nodes.find(n=>n.type==='TouchableOpacity' && n.props.children.some(c=>c?.props?.children?.includes('Did you mean')));
  button.props.onPress();
  assert.equal(value,'Starboy');
});
test('library landing, missing playlist and imported single list have functional first renders',()=>{
  const imported={id:'sp-1',name:'Saved',songs:[{...fixture,source:'spotify'}]};
  for(const id of [null,'deleted','sp-1']){
    const view=render(LibraryScreen({playlists:[...lists,imported],viewingPlaylistId:id,accentColor:'#ff3355',setViewingPlaylistId:no}));
    assert.ok(view.text.includes('Saved'));
    assert.ok(view.text.includes(id==='sp-1'?'Play in order':'Spotify'));
  }
});
test('Up Next renders prepared and pending items and calls jump on the selected track',()=>{
  let selected=null;
  const saved=modules['../contexts/PlayerContext'].usePlayer;
  modules['../contexts/PlayerContext'].usePlayer=()=>({...saved(),activePlaylist:[fixture,{...fixture,id:'two',title:'Ready'}],waiting:[{...fixture,id:'three',title:'Later'}],jumpTo:id=>selected=id});
  try {
    const view=render(UpNext({accent:'#ff3355',close:no,disableShuffle:no,shuffle:false}));
    assert.ok(view.text.includes('Ready') && view.text.includes('Later') && view.text.includes('Pending'));
    const row=view.nodes.find(n=>n.type==='Pressable'&&n.props.children.some(c=>c?.props?.children?.some(t=>t?.props?.children?.includes('Later'))));
    row.props.onPress();
    assert.equal(selected,'three');
  }finally{modules['../contexts/PlayerContext'].usePlayer=saved;}
});
