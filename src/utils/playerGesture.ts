type Touch = { identifier: number | string; pageX: number; pageY: number };
type Swipe = 'next' | 'prev' | 'toggle' | 'queue' | 'close' | null;

export function singleSwipe(dx: number, dy: number): Swipe {
  if (Math.abs(dx) >= 72 && Math.abs(dx) > 1.5 * Math.abs(dy)) {
    return dx < 0 ? 'next' : 'prev';
  }
  if (Math.abs(dy) >= 100 && Math.abs(dy) > 1.5 * Math.abs(dx)) {
    return dy < 0 ? 'queue' : 'close';
  }
  return null;
}

// RN reports zero active touches at release. Remember both fingers while
// they're down, including their IDs so crossing or lifting one can't skip.
export function artworkGesture() {
  let pair: Touch[] = [];
  let invalid = false;
  let lifted = false;
  let matched = false;

  function sample(touches: readonly Touch[]) {
    if (touches.length > 2 || (lifted && touches.length > 1)) invalid = true;
    if (invalid || lifted || touches.length !== 2) return;
    if (!pair.length) {
      pair = touches.map(({ identifier, pageX, pageY }) => ({ identifier, pageX, pageY }));
      return;
    }
    const moves = pair.map(start => {
      const point = touches.find(touch => touch.identifier === start.identifier);
      if (!point) return 0;
      const dx = point.pageX - start.pageX;
      const dy = point.pageY - start.pageY;
      return Math.abs(dy) >= 60 && Math.abs(dy) > 1.5 * Math.abs(dx) ? Math.sign(dy) : 0;
    });
    matched = moves[0] !== 0 && moves[0] === moves[1];
  }

  return {
    sample,
    lift() { lifted = true; },
    multi() { return invalid || pair.length > 0; },
    finish(dx: number, dy: number): Swipe {
      if (invalid) return null;
      if (pair.length) return matched ? 'toggle' : null;
      return singleSwipe(dx, dy);
    },
  };
}
