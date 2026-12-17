const factorLabels: Record<string, readonly [string, string]> = {
  SKILL_REQUIRED: ['Kỹ năng bắt buộc', 'Required skills'],
  SKILL_PREFERRED: ['Kỹ năng ưu tiên', 'Preferred skills'],
  EXPERIENCE: ['Kinh nghiệm làm việc', 'Work experience'],
  EDUCATION: ['Học vấn & bằng cấp', 'Education'],
  PROJECT: ['Dự án liên quan', 'Relevant projects'],
  SEMANTIC: ['Mức độ phù hợp ngữ nghĩa', 'Semantic match'],
  GITHUB_SUPPORTING: ['Tín hiệu GitHub bổ trợ', 'GitHub supporting signal'],
};

export function factorDisplayName(name: string, vi: boolean): string {
  const known = factorLabels[name];
  if (known) return known[vi ? 0 : 1];
  return /^[A-Z][A-Z0-9_]*$/.test(name)
    ? (vi ? 'Yếu tố chưa xác định' : 'Unknown factor')
    : name;
}
