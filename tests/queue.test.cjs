const test = require('node:test');
const assert = require('node:assert/strict');
const { createQueue, mediaItem, songFromItem } = require('../.test-build/services/PlayerService.js');

const song = id => ({ id, url: 'https://example.invalid/test-' + id, title: 'Track ' + id, artist: 'Artist', artwork: '', duration: 60 });
const tick = () => new Promise(resolve => setImmediate(resolve));
function fixture(overrides = {}, options={}) {
  const errors = [];
  const player = {
    items: [], current: null, plays: 0,
    getQueue() { return [...this.items]; },
    getActiveMediaItemIndex() { return this.current; },
    setMediaItems(items) { this.items = items; this.current = 0; },
    addMediaItems(items) { this.items.push(...items); },
    removeMediaItems(from, to) { this.items.splice(from, to-from); },
    removeMediaItem(index) { this.items.splice(index,1); },
    insertMediaItem(index, item) { this.items.splice(index, 0, item); },
    moveMediaItem(from, to) {
      const current = this.items[this.current];
      this.items.splice(to, 0, ...this.items.splice(from, 1));
      this.current = this.items.indexOf(current);
    },
    play() { this.plays++; },
  };
  const catalog = {
    getSongDetails: async id => song(id),
    getRecommendations: async () => [],
    search: async () => [],
    ...overrides,
  };
  const queue = createQueue(player, catalog, message => errors.push(message),options);
  return { queue, player, errors, ids: () => player.items.map(t => t.mediaId) };
}

test('RNTP metadata round trip preserves identity, artwork and duration', () => {
  const track = { ...song('a'), artwork: 'file:///art.png' };
  assert.deepEqual(songFromItem(mediaItem(track)), track);
  assert.equal(mediaItem({ ...track, duration: Infinity }).duration, undefined);
  assert.equal(mediaItem(song('b')).artworkUrl, undefined);
});

test('empty selection and stale IDs are safe', async () => {
  const { queue, player, ids } = fixture();
  await queue.select(undefined, []);
  queue.reorder('a', 'top');
  assert.equal(player.plays, 0);
  assert.deepEqual(ids(), []);
});

test('a failed selection leaves the currently playing item in place', async () => {
  const { queue, player, errors, ids } = fixture({ getSongDetails: async id => id === 'a' ? song(id) : null });
  await queue.select(song('a'), []);
  await queue.select(song('b'), []);
  assert.deepEqual(ids(), ['a']);
  assert.equal(player.plays, 1);
  assert.equal(errors.length, 1);
});

test('newest selection wins when lookups finish in reverse order', async () => {
  const slow = Promise.withResolvers();
  const { queue, player, ids } = fixture({ getSongDetails: async id => id === 'a' ? slow.promise : song(id) });
  const old = queue.select(song('a'), []);
  await queue.select(song('b'), []);
  slow.resolve(song('a'));
  await old;
  assert.deepEqual(ids(), ['b']);
  assert.equal(player.plays, 1);
});

test('stale background batch and Play Next are discarded when switching tracks', async () => {
  const slow = Promise.withResolvers();
  const { queue, ids } = fixture({ getSongDetails: async id => id === 'slow' ? slow.promise : song(id) });
  await queue.select(song('a'), ['a', 'slow'].map(song));
  const next = queue.playNext(song('slow'));
  await queue.select(song('b'), []);
  slow.resolve(song('slow'));
  await next;
  await tick();
  assert.deepEqual(ids(), ['b']);
});

test('failed, empty and duplicate candidates do not become phantom rows', async () => {
  const { queue, ids } = fixture({ getSongDetails: async id => {
    if (id === 'bad') throw new Error('offline');
    if (id === 'empty') return { ...song(id), url: ' ' };
    return song(id);
  } });
  await queue.select(song('a'), ['a', 'bad', 'empty', 'a', 'b', 'b', '', 'c'].map(song));
  await tick();
  assert.deepEqual(ids(), ['a', 'b', 'c']);
});

test('refill after the initial 25 upcoming tracks respects the next window', async () => {
  const { queue, player, ids } = fixture();
  const list = Array.from({ length: 63 }, (_, i) => song(String(i)));
  await queue.select(list[0], list);
  await tick();
  assert.equal(ids().length, 26);
  player.current = 24;
  await queue.refill();
  assert.deepEqual(ids(), list.slice(0, 50).map(s => s.id));
  player.current = 48;
  await queue.refill();
  assert.deepEqual(ids(), list.map(s => s.id));
});

test('Play Next inserts after the actual current index and keeps it stable', async () => {
  const { queue, player, ids } = fixture();
  await queue.select(song('a'), ['a', 'b', 'c', 'd'].map(song));
  await tick();
  player.current = 1;
  await queue.playNext(song('x'));
  await queue.playNext(song('x'));
  assert.deepEqual(ids(), ['a', 'b', 'x', 'c', 'd']);
  await queue.playNext(song('d'));
  assert.deepEqual(ids(), ['a', 'b', 'd', 'x', 'c']);
  await queue.playNext(song('a'));
  assert.deepEqual(ids(), ['b', 'a', 'd', 'x', 'c']);
  assert.equal(player.current, 0);
  await queue.playNext(song('b'));
  assert.deepEqual(ids(), ['b', 'a', 'd', 'x', 'c']);
});

test('Play Next with an empty queue stages one item without autoplay', async () => {
  const { queue, player, ids } = fixture();
  await queue.playNext(song('x'));
  assert.deepEqual(ids(), ['x']);
  assert.equal(player.plays, 0);
});

test('reorder only changes upcoming items and rejects missing drop targets', async () => {
  const { queue, player, ids } = fixture();
  await queue.select(song('a'), ['a', 'b', 'c', 'd', 'e'].map(song));
  await tick();
  player.current = 1;
  queue.reorder('b', 'bottom');
  queue.reorder('a', 'top');
  queue.reorder('c', 'move', 'bad');
  assert.deepEqual(ids(), ['a', 'b', 'c', 'd', 'e']);
  queue.reorder('e', 'top');
  assert.deepEqual(ids(), ['a', 'b', 'e', 'c', 'd']);
  queue.reorder('e', 'bottom');
  queue.reorder('d', 'move', 'c');
  assert.deepEqual(ids(), ['a', 'b', 'd', 'c', 'e']);
});

test('recommendations keep different tracks in non-Latin scripts and filter the current ID', async () => {
  const { queue, ids } = fixture({ getRecommendations: async () =>
    ['a', 'b', 'c', 'c'].map(id => ({ ...song(id), title: 'गीत' })) });
  await queue.select(song('a'), [], true);
  await tick();
  assert.deepEqual(ids(), ['a', 'b', 'c']);
});
test('whole queue is visible before preloading completes and clear cancels late writes',async()=>{
  const slow=Promise.withResolvers();
  const {player,queue,ids}=fixture({getSongDetails:async id=>id==='1'?slow.promise:song(id)});
  const list=Array.from({length:500},(_,i)=>song(String(i)));
  await queue.select(list[0],list);
  assert.equal(queue.upcoming().length,499);
  assert.equal(queue.remaining()[0].id,'1');
  queue.remove();
  slow.resolve(song('1'));
  await tick();
  assert.deepEqual(ids(),['0']);
  assert.equal(player.plays,1);
  assert.deepEqual(queue.remaining(),[]);
});

test('reorder across the preload window, remove pending and loaded, protect current and history',async()=>{
  const {queue,player,ids}=fixture({}, {ahead:()=>2});
  const list='abcdefg'.split('').map(song);
  await queue.select(list[0],list);
  await tick();
  const order=()=>queue.upcoming().map(s=>s.id).join('');
  assert.deepEqual(ids(),['a','b','c']);
  queue.reorder('g','top');
  await tick();
  assert.equal(order(),'gbcdef');
  queue.reorder('b','bottom');
  await tick();
  assert.equal(order(),'gcdefb');
  queue.remove('d');
  queue.remove('c');
  queue.remove('a');
  await tick();
  assert.equal(order(),'gefb');
  player.current=1;
  queue.remove('a');
  queue.remove('g');
  queue.remove();
  assert.deepEqual(ids(),['a','g']);
  assert.equal(player.current,1);
});
test('failed selection retains pending entries and resumes active refill',async()=>{
  const {queue}=fixture({getSongDetails:async id=>id==='bad'?null:song(id)},{ahead:()=>1});
  const list='abcde'.split('').map(song);
  await queue.select(list[0],list);
  await tick();
  await queue.select(song('bad'),[]);
  assert.deepEqual(queue.upcoming().map(s=>s.id),['b','c','d','e']);
});
test('play next survives rapid taps in last-requested-first order and removes duplicates from pending',async()=>{
  const slow=Promise.withResolvers();
  const {queue,ids}=fixture({getSongDetails:async id=>id==='x'?slow.promise:song(id)},{ahead:()=>1});
  const list='abcd'.split('').map(song);
  await queue.select(list[0],list);
  await tick();
  const x=queue.playNext(song('x'));
  const d=queue.playNext(song('d'));
  slow.resolve(song('x'));
  await Promise.all([x,d]);
  assert.deepEqual(ids(),['a','d','x','b']);
  assert.deepEqual(queue.remaining().map(s=>s.id),['c']);
});
test('imported tracks match by title and artist once, carry separate occurrence IDs and honor manual match',async()=>{
  let queries=0;
  const {queue,player,ids}=fixture({searchTracks:async()=>{
    queries++;
    return [{...song('wrong'),title:'One',artist:'Other'},{...song('right'),title:'One'}];
  }});
  const repeated=['r1','r2','r3'].map(id=>({...song(id),source:'spotify',title:'One'}));
  repeated[2].catalogId='chosen';
  await queue.select(repeated[0],repeated);
  await tick();
  assert.deepEqual(ids(),['r1','r2','r3']);
  assert.deepEqual(player.items.map(s=>songFromItem(s).catalogId),['right','right','chosen']);
  assert.equal(queries,1);
});
test('unmatched import is not substituted and skipping failures is bounded',async()=>{
  let queries=0, skipped;
  const {queue,ids}=fixture({searchTracks:async()=>{queries++;return [song('wrong')];}},{ahead:()=>1,changed:(_,n)=>skipped=n});
  const list=[song('a'),...Array.from({length:20},(_,i)=>({...song(String(i)),source:'spotify'}))];
  await queue.select(list[0],list);
  await tick();
  assert.equal(queries,5);
  assert.equal(skipped,5);
  assert.deepEqual(ids(),['a']);
  assert.equal(queue.remaining().length,15);
});
test('reordering a pending song reuses prepared media and preserves all other positions',async()=>{
  const calls=[];
  const {queue,ids}=fixture({getSongDetails:async id=>{calls.push(id);return song(id);}},{ahead:()=>3});
  const list='abcdef'.split('').map(song);
  await queue.select(list[0],list);
  await tick();
  queue.reorder('f','top');
  await tick();
  assert.deepEqual(ids(),['a','f','b','c']);
  assert.deepEqual(queue.remaining().map(s=>s.id),['d','e']);
  assert.deepEqual(calls,['a','b','c','d','f']);
  queue.reorder('f','bottom');
  await tick();
  assert.deepEqual(ids(),['a','b','c','d']);
  assert.deepEqual(queue.remaining().map(s=>s.id),['e','f']);
  assert.equal(calls.length,5);
});
test('a failed native insertion can be retried without losing pending IDs',async()=>{
  const {player,queue,errors,ids}=fixture();
  const add=player.addMediaItems;
  player.addMediaItems=()=>{throw Error('not connected');};
  await queue.select(song('a'),['a','b','c'].map(song));
  await tick();
  assert.equal(errors.length,1);
  assert.deepEqual(queue.remaining().map(s=>s.id),['b','c']);
  player.addMediaItems=add;
  await queue.refill();
  assert.deepEqual(ids(),['a','b','c']);
});
