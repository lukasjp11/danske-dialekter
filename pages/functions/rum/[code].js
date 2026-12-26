import { enter } from '../../../server/enter.js';

export const onRequest = ({ request, env }) => enter(request, env);
