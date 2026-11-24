import {assertExperiment} from './config.js';
import {requireValue} from './values.js';

const approved=new WeakMap();
// Called only by the server bootstrap after private-file and latch validation.
// No HTTP field, game-state record or environment flag alone is a capability.
export function approvePaymentRuntime(runtime,config,application,latch){
 requireValue(application.production===true&&config.environment==='production','production_context');
 requireValue(runtime.store.kind==='postgres'&&runtime.store.world===application.world,'production_store');
 requireValue(!runtime.game.state.coinremitterExperiment&&!runtime.game.state.coinremitterCompatibilityProfile,'production_fixture');
 requireValue(!runtime.failed&&!runtime.store.failed&&!latch.stopped&&latch.persisted,'production_stopped');
 approved.set(runtime,{store:runtime.store,world:runtime.store.world,wallets:config.wallets,latch});
}
export function assertPaymentRuntime(runtime,config){
 if(config.environment==='qualification'){assertExperiment(runtime);return;}
 const permit=approved.get(runtime);requireValue(permit,'production_authority');
 requireValue(config.environment==='production'&&permit.wallets===config.wallets,'production_authority');
 requireValue(permit.store===runtime.store&&permit.world===runtime.store.world,'production_store');
 requireValue(!permit.latch.stopped,'emergency_stop',503);
}
