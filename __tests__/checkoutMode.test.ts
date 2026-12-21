import {env} from '../src/config/env';
import {openRazorpayCheckout} from '../src/services/payments/razorpayCheckout';
import RazorpayCheckout from 'react-native-razorpay';

jest.mock('react-native-razorpay', () => ({open: jest.fn()}));
jest.mock('../src/config/env', () => ({env: {PAYMENT_MODE:'test'}}));

const display = {name:'Driver', description:'Wallet'};
const checkout = {keyId:'rzp_test_FixtureOnly',orderId:'order_fixture',amountPaise:50000,currency:'INR' as const};
beforeEach(()=>jest.clearAllMocks());
test.each(['live','test'] as const)('%s build rejects the other checkout mode before opening native SDK', async mode=>{
  Object.assign(env,{PAYMENT_MODE:mode});
  const other = mode==='live'?'test':'live';
  await expect(openRazorpayCheckout({...checkout,keyId:'rzp_'+other+'_FixtureOnly'},display)).rejects.toMatchObject({kind:'unavailable'});
  expect(RazorpayCheckout.open).not.toHaveBeenCalled();
  await openRazorpayCheckout({...checkout,keyId:'rzp_'+mode+'_FixtureOnly'},display);
  expect(RazorpayCheckout.open).toHaveBeenCalledTimes(1);
});
