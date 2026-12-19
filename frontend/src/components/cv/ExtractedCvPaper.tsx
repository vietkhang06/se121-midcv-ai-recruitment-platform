import type { CVDraftData, CVReviewData } from '@/types';

type Data = { review: CVReviewData | null; draft: CVDraftData | null };
type Row = Record<string, unknown>;

const record = (value: unknown): Row => value && typeof value === 'object' && !Array.isArray(value) ? value as Row : {};
const valueText = (value: unknown): string => {
  if (typeof value === 'string' || typeof value === 'number') return String(value).trim();
  const row = record(value);
  return typeof row.name === 'string' ? row.name.trim() : typeof row.value === 'string' ? row.value.trim() : '';
};
const firstText = (...values: unknown[]): string => values.map(valueText).find(Boolean) || '';
const list = (...values: unknown[]): Row[] => {
  const rows = values.find(Array.isArray) as unknown[] | undefined;
  return rows?.map(record).filter((item) => Object.keys(item).length > 0) || [];
};
const safeUrl = (value: unknown): string | null => {
  const text = valueText(value);
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
    return ['http:', 'https:'].includes(url.protocol) ? url.toString() : null;
  } catch { return null; }
};

export function ExtractedCvPaper({ data, compact = false }: { data: Data | null; compact?: boolean }) {
  const review = data?.review;
  const draft = data?.draft;
  const structured = record(review?.structured);
  const personal = record(draft?.personal_info || structured.personalInfo || structured.personal_info);
  const name = firstText(personal.fullName, personal.full_name, structured.fullName, structured.full_name, structured.name);
  const headline = firstText(personal.headline, personal.title, structured.headline, structured.targetRole, structured.target_role);
  const contacts = [
    firstText(personal.email, structured.email), firstText(personal.phone, structured.phone),
    firstText(personal.address, personal.location, structured.address),
  ].filter(Boolean);
  const summaryValue = draft?.summary ?? structured.summary;
  const summary = firstText(record(summaryValue).content, record(summaryValue).text, summaryValue);
  const skillsSource = (draft?.skills ?? structured.skills) as unknown;
  const skills = Array.isArray(skillsSource) ? skillsSource.map(valueText).filter(Boolean) : [];
  const experiences = list(draft?.work_experience, structured.experience, structured.experiences);
  const education = list(draft?.education, structured.education, structured.educations);
  const projects = list(draft?.projects, structured.projects);
  const certifications = list(draft?.certifications, structured.certifications);
  const languages = list(draft?.languages, structured.languages);
  const links = record(draft?.links);
  const rawText = typeof review?.rawText === 'string' ? review.rawText.trim() : '';
  const linkItems = [
    ['GitHub', firstText(links.github_url, personal.githubUrl, personal.github_url, structured.githubUrl)],
    ['LinkedIn', firstText(links.linkedin_url, personal.linkedinUrl, personal.linkedin_url, structured.linkedinUrl)],
    ['Portfolio', firstText(links.portfolio_url)],
  ].map(([label, url]) => ({ label, href: safeUrl(url) })).filter((item) => item.href);
  const hasContent = Boolean(name || headline || contacts.length || summary || skills.length || experiences.length || education.length || projects.length || certifications.length || languages.length || linkItems.length || rawText);

  const section = (title: string, content: React.ReactNode, key: string) => content ? (
    <section key={key} className={compact ? 'mt-3' : 'mt-7'}>
      <h3 className={`border-b border-blue-100 pb-1 font-bold uppercase tracking-[.12em] text-blue-800 ${compact ? 'text-[8px]' : 'text-xs'}`}>{title}</h3>
      <div className={compact ? 'mt-1.5 text-[8px] leading-3.5' : 'mt-3 text-sm leading-6'}>{content}</div>
    </section>
  ) : null;

  const itemSection = (title: string, items: Row[], keys: string[], label: string) => section(title,
    items.length ? <div className={compact ? 'space-y-2' : 'space-y-4'}>{items.map((item, index) => {
      const heading = firstText(...keys.map((key) => item[key]));
      const subtitle = firstText(item.role, item.position, item.degree, item.fieldOfStudy, item.field_of_study, item.institution, item.issuer, item.language);
      const dates = [firstText(item.start_date, item.startDate, item.start_year), firstText(item.end_date, item.endDate, item.end_year, item.graduationYear)].filter(Boolean).join(' – ');
      const description = firstText(item.description);
      const tech = Array.isArray(item.technologies) ? item.technologies.map(valueText).filter(Boolean) : Array.isArray(item.techStack) ? item.techStack.map(valueText).filter(Boolean) : [];
      return <article key={`${label}-${index}`} className="min-w-0 break-words">
        {heading && <h4 className="font-semibold">{heading}</h4>}
        {(subtitle || dates) && <p className="text-slate-600">{[subtitle, dates].filter(Boolean).join(' · ')}</p>}
        {description && <p className="mt-1 whitespace-pre-wrap">{description}</p>}
        {tech.length > 0 && <p className="mt-1 text-slate-600">{tech.join(' · ')}</p>}
      </article>;
    })}</div> : null, label);

  return <article className={`mx-auto w-full bg-white text-slate-900 shadow-sm ring-1 ring-slate-200 ${compact ? 'h-full overflow-hidden p-4' : 'min-h-[1056px] max-w-[794px] p-7 sm:p-12'}`}>
    {!hasContent ? <div className="flex h-full min-h-48 items-center justify-center text-center text-sm text-slate-500">{['PROCESSING', 'QUEUED', 'EXTRACTING'].includes(review?.status?.toUpperCase() || '') ? 'Đang bóc tách nội dung CV' : review?.status?.toUpperCase() === 'FAILED' ? 'Bóc tách CV chưa thành công' : 'Chưa có dữ liệu bóc tách'}</div> : <>
      <header className="border-b-2 border-blue-700 pb-3">
        {name && <h2 className={compact ? 'break-words text-sm font-bold text-slate-900' : 'break-words text-3xl font-bold text-slate-900'}>{name}</h2>}
        {headline && <p className={`mt-1 font-semibold text-blue-800 ${compact ? 'text-[9px]' : 'text-base'}`}>{headline}</p>}
        {contacts.length > 0 && <p className={`mt-2 break-words text-slate-600 ${compact ? 'text-[7px] leading-3' : 'text-xs'}`}>{contacts.join(' · ')}</p>}
      </header>
      {section('Tóm tắt', summary ? <p className="whitespace-pre-wrap">{summary}</p> : null, 'summary')}
      {section('Kỹ năng', skills.length ? <p className="break-words">{skills.join(' · ')}</p> : null, 'skills')}
      {itemSection('Kinh nghiệm', experiences, ['role', 'position', 'title', 'company'], 'experience')}
      {itemSection('Dự án', projects, ['name', 'title'], 'projects')}
      {itemSection('Học vấn', education, ['institution', 'school', 'name'], 'education')}
      {itemSection('Chứng chỉ', certifications, ['name', 'title'], 'certifications')}
      {itemSection('Ngôn ngữ', languages, ['language', 'name'], 'languages')}
      {linkItems.length > 0 && section('Liên kết', <ul className="space-y-1">{linkItems.map((item) => <li key={item.label}><span className="font-semibold">{item.label}: </span><a href={item.href!} target="_blank" rel="noopener noreferrer" className="break-all text-blue-800 underline">{item.href}</a></li>)}</ul>, 'links')}
      {!draft && !name && !headline && !skills.length && !experiences.length && !education.length && !projects.length && rawText && section('Văn bản bóc tách', <pre className={`whitespace-pre-wrap break-words font-sans ${compact ? 'line-clamp-[12]' : ''}`}>{rawText}</pre>, 'raw-text')}
      {!compact && <p className="mt-8 text-[10px] text-slate-500">{draft ? `Dữ liệu CV hiện tại · ${draft.status || review?.status || 'DRAFT'}` : `Dữ liệu bóc tách · ${review?.status || 'UNKNOWN'}`}</p>}
    </>}
  </article>;
}
