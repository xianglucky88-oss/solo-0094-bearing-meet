import { meetProduct, drillProduct } from '../domain/index.js';
import { createSession, replaceSource } from './session.js';
import { draw } from './screen.js';
import { bind } from './inputs.js';
import { commands } from './commands.js';

const state = createSession();
const render = () => {
    const product = state.product;
    const isDrill = state.source?.mode === 'drill';
    document.querySelector('#mode-meet').setAttribute('aria-pressed', String(!isDrill));
    document.querySelector('#mode-drill').setAttribute('aria-pressed', String(isDrill));
    draw(product, state, value => { state.view = value; render(); });
    commands(product, state, render);
};

bind(source => {
    replaceSource(state, source);
    document.querySelector('#source-text').value = JSON.stringify(state.source, null, 2);
    render();
}, mode => (mode === 'drill' ? drillProduct : meetProduct).sample(), message => { document.querySelector('#notice').textContent = message; });

// 默认载入原定向赛示例，保持原首页行为。
replaceSource(state, meetProduct.sample());
document.querySelector('#source-text').value = JSON.stringify(state.source, null, 2);
render();

// 模式切换：原定向赛 / 共轴双席演练。
document.querySelector('#mode-meet').onclick = () => {
    replaceSource(state, meetProduct.sample());
    document.querySelector('#source-text').value = JSON.stringify(state.source, null, 2);
    render();
};
document.querySelector('#mode-drill').onclick = () => {
    replaceSource(state, drillProduct.sample());
    document.querySelector('#source-text').value = JSON.stringify(state.source, null, 2);
    render();
};
