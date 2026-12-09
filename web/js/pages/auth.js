import { h, toast } from '../ui.js?v=20261208-cloud1';
import { signIn, state } from '../app.js?v=20261208-cloud1';
import { field } from '../ui.js?v=20261208-cloud1';

export function renderLogin(main) {
  if (!state.meta.demo) {
    const register=location.hash==='#/register';
    const name=h('input',{class:'input',required:true,minlength:4,maxlength:32,autocomplete:'username',autocapitalize:'none'});
    const password=h('input',{class:'input',type:'password',required:true,minlength:10,maxlength:128,autocomplete:register?'new-password':'current-password'});
    const submit=h('button',{type:'submit',class:'btn btn--primary'},register?'注册并登录':'登录');
    const error=h('div',{class:'form-err',role:'alert'});
    const form=h('form',{class:'panel stack',onsubmit:async(event)=>{
      event.preventDefault();
      if (submit.disabled) return;
      submit.disabled=true; error.textContent='';
      try { await signIn({name:name.value,password:password.value,register}); }
      catch(e){ error.textContent=e.message; } finally { submit.disabled=false; }
    }},field('账号',name,'4–32 位字母、数字或下划线'),field('密码',password,'10–128 位字符'),error,submit,
      h('a',{class:'linklike',href:register?'#/login':'#/register'},register?'已有账号，去登录':'注册智寻账号'));
    main.append(h('section',{class:'wrap wrap--tight section stack'},h('h1',{},register?'注册智寻账号':'登录智寻'),form));
    return;
  }
  const choices = [
    ['student', '以演示失主进入', '发布失物、提交认领和查看交接码'],
    ['finder', '以演示拾主进入', '发布拾物、接收消息和审核认领'],
    ['desk', '以演示服务点进入', '核对交接并处理演示反馈'],
  ];
  const buttons = choices.map(([key, label]) => h('button', {
    class: 'btn btn--primary', type: 'button',
    onclick: async () => {
      buttons.forEach((button) => { button.disabled = true; });
      try { await signIn(key); }
      catch (error) {
        toast(error.message, 'err');
        buttons.forEach((button) => { button.disabled = false; });
      }
    },
  }, label));
  main.append(h('section', { class: 'section' }, h('div', { class: 'wrap wrap--tight' },
    h('h1', {}, '选择演示身份'),
    h('p', { class: 'muted' }, '使用预置身份即可体验。各身份共用当前浏览器中的演示记录，无需输入个人信息。'),
    h('div', { class: 'panel stack' }, ...choices.map(([, , desc], i) =>
      h('div', { class: 'row row--wrap' }, buttons[i], h('span', { class: 'muted' }, desc)))))));
}
