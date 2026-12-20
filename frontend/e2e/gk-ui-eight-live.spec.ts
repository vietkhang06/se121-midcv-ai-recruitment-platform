import { test, expect, type Page } from '@playwright/test';
import { writeFile } from 'node:fs/promises';

const env = process.env;
const job = env.MIDCV_E2E_HR_A_JOB_ID;
const cv = env.MIDCV_E2E_CV_ID;
test.setTimeout(90000);
async function login(page: Page, role: 'CANDIDATE'|'EMPTY'|'HR_A') {
  const email = env['MIDCV_E2E_'+role+'_EMAIL'];
  const password = env['MIDCV_E2E_'+role+'_PASSWORD'];
  if (!email || !password || !cv || !job || env.MIDCV_E2E_WEB_URL !== 'http://localhost:3000')
    throw Error('Supply localhost QA users, job and CV identifiers');
  await page.goto('/login');
  await page.locator('#auth-login-email').fill(email);
  await page.locator('#auth-login-password').fill(password);
  const res = page.waitForResponse(r=>r.request().method()==='POST' && r.url().endsWith('/auth/login'));
  await page.getByTestId('auth-modal').getByRole('button',{name:'Đăng nhập ngay'}).click();
  expect((await res).status()).toBe(200);
  await page.waitForURL(url=>url.pathname.startsWith(role==='HR_A'?'/recruiter':'/candidate'));
  await expect(page.getByTestId('auth-modal')).toHaveCount(0);
}
for(const width of [390,768,1440]){
  test('PDF '+width,async({page},info)=>{
    await page.setViewportSize({width,height:900});
    await login(page,'CANDIDATE');
    const loaded=page.waitForResponse(r=>r.url().includes('/candidate/cvs/'+cv)&&r.status()===200);
    await page.goto('/candidate/cvs/builder?edit='+cv);
    await loaded;
    await expect(page.getByLabel('Họ và tên',{exact:true})).toHaveValue(/\S/);
    const button=page.getByRole('button',{name:'In hoặc lưu CV thành PDF'});
    await expect(button).toBeVisible();
    const pdf=await page.pdf({path:info.outputPath('cv.pdf'),format:'A4',printBackground:true});
    expect(pdf.subarray(0,5).toString()).toBe('%PDF-');
    await button.focus();
    await expect(button).toBeFocused();
    await page.screenshot({path:info.outputPath('editor.png')});
    await page.evaluate(()=>window.addEventListener('beforeprint',e=>{
      if(e.isTrusted)document.documentElement.dataset.nativePrint='yes';
    },{once:true}));
    await page.keyboard.press('Enter');
    await expect(page.locator('html')).toHaveAttribute('data-native-print','yes');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(2);
  });
  test('Quick Apply '+width,async({page,context},info)=>{
    await page.setViewportSize({width,height:900});
    await login(page,'EMPTY');
    await page.goto('/jobs');
    const apply=page.getByRole('button',{name:'Ứng tuyển',exact:true}).first();
    await expect(page.getByRole('heading',{name:/Đang tải danh sách việc làm/})).toBeHidden({timeout:30000});
    await expect(apply).toBeEnabled({timeout:30000});
    await page.evaluate(()=>{
      new MutationObserver(records=>{
        for(const record of records)for(const n of record.addedNodes){
          if(n.textContent?.includes('Đang tải danh sách CV'))document.documentElement.dataset.cvLoading='yes';
        }
      }).observe(document.body,{childList:true,subtree:true});
    });
    const dialog=page.getByRole('dialog',{name:'Ứng tuyển',exact:true});
    const cvList=(url:string)=>new URL(url).pathname.endsWith('/candidate/cvs');
    const failed=page.waitForEvent('requestfailed',r=>cvList(r.url()));
    void failed.catch(()=>{});
    await context.setOffline(true);
    try {
      await apply.click();
      await expect(dialog).toBeVisible();
      const req=await failed;
      console.log('network',req.failure()?.errorText);
      await expect(page.locator('html')).toHaveAttribute('data-cv-loading','yes');
      await expect(dialog.getByRole('alert')).toContainText('Không tải được CV');
      await page.screenshot({path:info.outputPath('error.png')});
    } finally {await context.setOffline(false);}
    const retry=dialog.getByRole('button',{name:'Thử tải lại'});
    await retry.focus();
    const ready=page.waitForResponse(r=>cvList(r.url())&&r.request().method()==='GET');
    await page.keyboard.press('Enter');
    const response=await ready;
    expect(response.status()).toBe(200);
    const data=(await response.json()).data;
    expect(data.content??data).toEqual([]);
    await expect(dialog.getByRole('link',{name:'Tải lên, tạo hoặc xác nhận CV'})).toBeVisible();
    await page.screenshot({path:info.outputPath('empty.png')});
    const controls=dialog.locator('button:not([disabled]), a[href], input:not([disabled]), select:not([disabled])').filter({visible:true});
    await controls.last().focus();
    await page.keyboard.press('Tab');
    await expect(controls.first()).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(controls.last()).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect.poll(()=>page.evaluate(()=>document.body.style.overflow)).not.toBe('hidden');
  });
}

for(const kind of ['matchFactors','requiredSkillsStatus']){
  test('Ranking '+kind,async({page},info)=>{
    await login(page,'HR_A');
    const result=page.waitForResponse(r=>r.request().method()==='GET'&&r.url().endsWith('/inspection'));
    await page.goto('/recruiter/jobs/'+job+'/ranking');
    const res=await result;
    expect(res.status()).toBe(200);
    const data=(await res.json()).data;
    expect(data.detailAccess).toBe(true);
    const rows=data[kind];
    expect(rows.length).toBeGreaterThan(0);
    const states=rows.map((r:{status:string})=>r.status);
    console.log(kind,states.join(','));
    await writeFile(info.outputPath('states.json'),JSON.stringify(states));
    for(const row of rows){
      if(kind==='matchFactors'){
        const labels: Record<string,string>={AVAILABLE:'Có dữ liệu', MISSING_EVIDENCE:'Thiếu bằng chứng',NOT_APPLICABLE:'Không áp dụng',NOT_AVAILABLE:'Chưa có dữ liệu'};
        const score=row.score===null?'—':new Intl.NumberFormat('vi-VN',{maximumFractionDigits:1}).format(row.score)+'%';
        await expect(page.getByTitle(row.factorName,{exact:true}).locator('..')).toContainText((labels[row.status]??'Chưa xác định')+' ('+score+')');
      }else{
        const item=page.locator('div.flex.items-center.justify-between.mb-1').filter({has:page.getByText(row.skillName,{exact:true})});
        await expect(item).toContainText(row.status==='MISSING'?'Còn thiếu':row.status==='MATCH'?'Khớp 100%':row.status==='PARTIAL'?'Khớp một phần':'Chưa đủ dữ liệu');
      }
    }
    await page.screenshot({path:info.outputPath(kind+'.png'),fullPage:true});
    info.annotations.push({type:'coverage',description:'Live only: '+states.join(', ')});
  });
}
