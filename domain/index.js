import { product as meetProduct } from './product.js';
import { drillSample } from './drill-sample.js';
import { drillViews } from './drill-views.js';
import { loadDrill, drillControls } from './drill-product.js';

const drillProduct = {
    sample: drillSample,
    load: loadDrill,
    controls: drillControls,
    views: drillViews(),
};

// 统一产品：原定向赛（mode 缺省/meet）与共轴双席演练（mode=drill）。
// 原定向赛的领域、视图与检查完全不变。
export function pickProduct(source) {
    return source && source.mode === 'drill' ? drillProduct : meetProduct;
}

export { meetProduct, drillProduct };
