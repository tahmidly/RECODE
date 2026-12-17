// Scrolls a page the way a visitor would and takes a picture after every move.
// The original and the rebuilt page make the same moves, so the pictures can be compared.
const MOVES = [[100, 'a little down'], [150, 'further down'], [500, 'down'], [900, 'far down'], [-120, 'a little up'], [-300, 'further up'], [400, 'down again'], [-9000, 'back to the top']];

// With targets, the moves aim for the same scroll positions as the original had.
export async function scrollShots(page, targets, wanted = () => true) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.mouse.move(3, 450);
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForTimeout(700);
  const shots = [];
  for (const [i, [plan, label]] of MOVES.entries()) {
    if (!wanted()) return [];
    const y = () => page.evaluate(() => scrollY);
    const dy = targets && plan > -1000 ? (targets[i] - await y()) || plan : plan;
    // Small steps, because real scrolling arrives in small steps as well.
    const step = Math.sign(dy) * 100;
    for (let left = Math.abs(dy); left > 0; left -= 100) {
      await page.mouse.wheel(0, left >= 100 ? step : Math.sign(dy) * left);
      await page.waitForTimeout(30);
      if (dy < -1000 && await page.evaluate(() => scrollY <= 0)) break;
    }
    // A header that changes size moves the page a little. Finish the move in the same direction.
    if (targets) for (let k = 0; k < 3; k++) { await page.waitForTimeout(400); const rest = targets[i] - await y(); if (Math.abs(rest) < 1 || Math.sign(rest) !== Math.sign(dy)) break; await page.mouse.wheel(0, rest); }
    await page.waitForTimeout(700);
    shots.push({ label, y: Math.round(await page.evaluate(() => scrollY)), shot: await page.screenshot({ animations: 'disabled', caret: 'hide' }) });
  }
  return shots;
}
