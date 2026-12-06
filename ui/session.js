import { pickProduct } from '../domain/index.js';

export function createSession() {
    return { product: null, source: null, result: null, view: null, options: {}, message: '' };
}

export function replaceSource(state, source) {
    const product = pickProduct(source);
    const result = product.load(source);
    Object.assign(state, {
        product,
        source,
        result,
        view: product.views[0].id,
        options: {},
        message: source.mode === 'drill' ? '双席演练素材已载入。' : '素材已载入。',
    });
}
