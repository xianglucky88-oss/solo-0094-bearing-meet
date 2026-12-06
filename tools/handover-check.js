import { runHandoverAcceptance } from '../domain/handover-acceptance.js';

try {
    const lines = runHandoverAcceptance();
    for (const line of lines)
        console.log(line);
    console.log('handover | 全部返站交凭证验收断言通过');
} catch (error) {
    console.error('handover | 返站交凭证验收失败');
    console.error(error?.stack ?? error);
    process.exitCode = 1;
}
