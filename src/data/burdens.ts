export const burdens = [
  { id: 'mortgage', label: '房贷月供', reference: 3200 },
  { id: 'car', label: '车贷养车', reference: 1400 },
  { id: 'parents', label: '赡养父母', reference: 1000 },
  { id: 'children', label: '子女养育', reference: 1800 },
  { id: 'health', label: '慢病医疗', reference: 500 },
  { id: 'pet', label: '宠物开销', reference: 350 },
  { id: 'debt', label: '债务还款', reference: 1000 },
  { id: 'education', label: '备考进修', reference: 500 },
  { id: 'insurance', label: '自缴社保', reference: 1100 },
  { id: 'work', label: '职业前置成本', reference: 400 },
  { id: 'visits', label: '异地探亲', reference: 350 },
  { id: 'care', label: '心理照护', reference: 600 },
] as const;

export type BurdenId = (typeof burdens)[number]['id'];
