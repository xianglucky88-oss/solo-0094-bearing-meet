const MEET_ZONE_KEYS = ['zones', 'startZones', 'startAreas', 'startingZones', 'startingAreas', '起跑区', '起跑区域'];

function hasMeetZones(source) {
    return MEET_ZONE_KEYS.some(key => Array.isArray(source?.[key]));
}

export function createSession(product) {
    return {
        source: null,
        result: null,
        view: product.views[0].id,
        options: {},
        message: '',
        meet: product.createMeetSession ? product.createMeetSession(product.sampleMeet()) : null,
    };
}
export function replaceSource(product, state, source) {
    const result = product.load(source);
    const useSourceZones = hasMeetZones(source);
    const meetSource = useSourceZones ? source : product.sampleMeet();
    const meet = product.createMeetSession ? product.createMeetSession(meetSource) : state.meet;
    Object.assign(state, {
        source,
        result,
        options: {},
        message: useSourceZones ? '素材已载入。' : '普通单轮素材已载入；“两轮换场”页使用内置起跑区示例。',
        meet,
    });
}
