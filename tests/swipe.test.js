import { group, test, assert } from './runner.js';
import { axisOf, shouldSwitch } from '../js/ui/swipe.js';

const W = 390;

group('swipe: листание вкладок пальцем', () => {
  test('дрожание пальца при нажатии — не листание', () => {
    assert.equal(axisOf(0, 0), null);
    assert.equal(axisOf(6, -7), null);
  });
  test('вбок — листаем, вниз и по диагонали — прокрутка', () => {
    assert.equal(axisOf(-14, 3), 'x');
    assert.equal(axisOf(14, 5), 'x');
    assert.equal(axisOf(2, 14), 'y');
    assert.equal(axisOf(12, 12), 'y');
  });
  test('медленно: перелистываем после трети экрана', () => {
    assert.equal(shouldSwitch(-100, 0, W), false);
    assert.equal(shouldSwitch(-140, 0, W), true);
    assert.equal(shouldSwitch(140, 0, W), true);
  });
  test('резкое смахивание — хватает короткого движения, но не случайного', () => {
    assert.equal(shouldSwitch(-40, -0.8, W), true);
    assert.equal(shouldSwitch(-12, -0.8, W), false);
  });
  test('повёл обратно — остаёмся', () => {
    assert.equal(shouldSwitch(-200, 0.5, W), false);
    assert.equal(shouldSwitch(0, 1, W), false);
  });
});
