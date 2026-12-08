import { product } from '../domain/product.js';
import { createSession, replaceSource } from './session.js';
import { draw } from './screen.js';
import { bind } from './inputs.js';
import { commands } from './commands.js';
const state = createSession(product);
const render = () => {
    draw(product, state, value => { state.view = value; render(); });
    commands(product, state, render);
};
bind(source => {
    replaceSource(product, state, source);
    if (source?.broadcast)
        state.view = product.views.some(view => view.id === 'broadcast') ? 'broadcast' : state.view;
    document.querySelector('#source-text').value = JSON.stringify(state.source, null, 2);
    render();
}, () => product.sample(), message => { document.querySelector('#notice').textContent = message; }, () => product.broadcastSample());
replaceSource(product, state, product.sample());
document.querySelector('#source-text').value = JSON.stringify(state.source, null, 2);
render();
