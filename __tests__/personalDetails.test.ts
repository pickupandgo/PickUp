import {formatBirth,validateForm,postal} from '../src/services/onboarding/personalDetails';
const form={name:'  Test   Driver ',dateOfBirth:'20/12/2008',email:' test@example.org ',city:'Jodhpur',pinCode:'342001',state:'Rajasthan',residentialAddress:'Test Road'};
const now=new Date('2026-12-20T10:00:00Z');
it('uses calendar birthdays, normalizes fields and sends ISO dates',()=>{
 const {input,errors}=validateForm(form,18,now);
 expect(errors).toEqual({});
 expect(input).toMatchObject({name:'Test Driver',dateOfBirth:'2008-12-20',email:'test@example.org'});
 expect(formatBirth('20122008')).toBe(form.dateOfBirth);
});
it.each(['31/02/2000','21/12/2008','01/01/1900','21/12/2026','29/02/2001',''])('blocks invalid or ineligible date %s',dateOfBirth=>{
 expect(validateForm({...form,dateOfBirth},18,now).errors.dateOfBirth).toBeTruthy();
});
it('checks all seven required fields',()=>{
 expect(Object.keys(validateForm({name:'',dateOfBirth:'',email:'',city:'',state:'',pinCode:'012345',residentialAddress:''}).errors)).toHaveLength(7);
});
it('contains offline district hints and state/UT choices',()=>{
 const [id,city]=postal.pins['342001'];
 expect(city).toBe('Jodhpur');expect(postal.states[id]).toBe('Rajasthan');
 expect(postal.states).toHaveLength(36);
});
