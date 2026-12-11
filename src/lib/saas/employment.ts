export const employmentRequirements = {
  profile_photo: "Profile photo",
  birth_date: "Date of birth",
  residential_address: "Residential address",
  phone: "Phone number",
  passport: "Passport",
  right_to_work: "Right to work",
  cscs_card: "CSCS card",
  qualification: "Qualifications",
  training_certificate: "Training certificates",
} as const;

export const requirementLabel = (kind: string) => employmentRequirements[kind as keyof typeof employmentRequirements] ?? kind;
