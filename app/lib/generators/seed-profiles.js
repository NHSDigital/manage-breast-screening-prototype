// app/lib/generators/seed-profiles.js

const DEFAULT_SEED_DATA_PROFILE = 'realistic'
const CUSTOM_SEED_DATA_PROFILE = 'custom'

const isObject = (value) => {
  return value && typeof value === 'object' && !Array.isArray(value)
}

const mergeDeep = (base, override) => {
  if (!isObject(base) || !isObject(override)) {
    return override === undefined ? base : override
  }

  const result = { ...base }

  Object.keys(override).forEach((key) => {
    const baseValue = base[key]
    const overrideValue = override[key]

    if (isObject(baseValue) && isObject(overrideValue)) {
      result[key] = mergeDeep(baseValue, overrideValue)
      return
    }

    result[key] = overrideValue
  })

  return result
}

const SEED_DATA_PROFILE_DEFAULTS = {
  // How generated reads behave. Named `reads` rather than `imageReading` -
  // nothing in the data model is called imageReading any more, and the reads
  // themselves are what this shapes.
  reads: {
    probabilityFirstReaderOpinionMatchesImages: 0.95
  },
  episodes: {
    // How past rounds turned out. Overriding this is what stops a profile's
    // claim about the current round being contradicted by a participant's
    // history - 'all normals' shouldn't show past referrals for treatment.
    historicOutcomeWeights: {
      routine_recall: 0.9,
      refer_for_treatment: 0.03,
      no_result: 0.07
    }
  },
  reading: {
    // null = no limit (use default clinic-pattern behaviour)
    // 0 = empty backlog, n = limit backlog to n cases
    backlogLimit: null,
    // Of backlog cases, what fraction have already been read once by someone else
    backlogPartialReadRatio: 0.5
  },
  medicalInformation: {
    probabilityOfSymptoms: 0.05,
    probabilityOfHRT: 0.2,
    probabilityOfPregnancyBreastfeeding: 0.01,
    probabilityOfOtherMedicalInfo: 0.12,
    probabilityOfBreastFeatures: 0.06,
    probabilityOfMultipleBreastFeatures: 0.2,
    probabilityOfMedicalHistory: 0.2,
    probabilityOfMastectomy: 0.35
  },
  specialAppointment: {
    probability: 0.04
  },
  // Of scheduled and completed appointments
  appointmentNotes: {
    probability: 0.2
  },
  previousMammograms: {
    rate: 0.02
  },
  mammogram: {
    scenarioWeights: {
      standard: 0.95,
      extraImages: 0.02,
      technicalRepeat: 0.01,
      incomplete: 0.01,
      incompleteImperfect: 0.01
    },
    imperfectChanceForTechnicalOrIncomplete: 0.08,
    notesForReaderChanceWithoutImperfect: 0.03
  },
  imageSetSelection: {
    contextualTagWeights: {
      default: {
        normal: 0.87,
        abnormal: 0.09,
        indeterminate: 0.02,
        technical: 0.02
      },
      symptoms: {
        normal: 0.7,
        abnormal: 0.15,
        indeterminate: 0.08,
        technical: 0.07
      },
      imperfect: {
        normal: 0.2,
        abnormal: 0.1,
        indeterminate: 0,
        technical: 0.7
      },
      symptomsAndImperfect: {
        normal: 0.2,
        abnormal: 0.3,
        indeterminate: 0.05,
        technical: 0.45
      }
    }
  }
}

const SEED_DATA_PROFILE_DEFINITIONS = [
  {
    key: 'realistic',
    label: 'Realistic',
    description: 'Roughly realistic distribution',
    settings: {}
  },
  {
    key: 'medium',
    label: 'Medium levels of issues',
    description: 'More symptoms, medical history and abnormalities',
    settings: {
      medicalInformation: {
        probabilityOfSymptoms: 0.15,
        probabilityOfHRT: 0.3,
        probabilityOfPregnancyBreastfeeding: 0.05,
        probabilityOfOtherMedicalInfo: 0.2,
        probabilityOfBreastFeatures: 0.15,
        probabilityOfMultipleBreastFeatures: 0.3,
        probabilityOfMedicalHistory: 0.5,
        probabilityOfMastectomy: 0.4
      },
      specialAppointment: {
        probability: 0.08
      },
      previousMammograms: {
        rate: 0.05
      },
      mammogram: {
        scenarioWeights: {
          standard: 0.7,
          extraImages: 0.1,
          technicalRepeat: 0.1,
          incomplete: 0.07,
          incompleteImperfect: 0.03
        },
        imperfectChanceForTechnicalOrIncomplete: 0.15,
        notesForReaderChanceWithoutImperfect: 0.05
      },
      imageSetSelection: {
        contextualTagWeights: {
          default: {
            normal: 0.7,
            abnormal: 0.15,
            indeterminate: 0.1,
            technical: 0.05
          }
        }
      }
    }
  },
  {
    key: 'high',
    label: 'High levels of issues',
    description:
      'Lots of symptoms, medical history and high chance of abnormalities',
    settings: {
      medicalInformation: {
        probabilityOfSymptoms: 0.25,
        probabilityOfHRT: 0.35,
        probabilityOfPregnancyBreastfeeding: 0.08,
        probabilityOfOtherMedicalInfo: 0.3,
        probabilityOfBreastFeatures: 0.25,
        probabilityOfMultipleBreastFeatures: 0.45,
        probabilityOfMedicalHistory: 0.65,
        probabilityOfMastectomy: 0.5
      },
      specialAppointment: {
        probability: 0.2
      },
      previousMammograms: {
        rate: 0.2
      },
      mammogram: {
        scenarioWeights: {
          standard: 0.45,
          extraImages: 0.15,
          technicalRepeat: 0.2,
          incomplete: 0.12,
          incompleteImperfect: 0.08
        },
        imperfectChanceForTechnicalOrIncomplete: 0.3,
        notesForReaderChanceWithoutImperfect: 0.08
      },
      imageSetSelection: {
        contextualTagWeights: {
          default: {
            normal: 0.45,
            abnormal: 0.3,
            indeterminate: 0.15,
            technical: 0.1
          }
        }
      }
    }
  },
  {
    divider: true,
    label: '---'
  },
  {
    key: 'allNormals',
    label: 'All normals',
    description: 'No symptoms and normal image outcomes',
    settings: {
      medicalInformation: {
        probabilityOfSymptoms: 0.0
      },
      mammogram: {
        scenarioWeights: {
          standard: 1,
          extraImages: 0,
          technicalRepeat: 0,
          incomplete: 0,
          incompleteImperfect: 0
        },
        imperfectChanceForTechnicalOrIncomplete: 0,
        notesForReaderChanceWithoutImperfect: 0
      },
      previousMammograms: {
        rate: 0
      },
      // Nothing was ever found, in this round or any before it
      episodes: {
        historicOutcomeWeights: {
          routine_recall: 0.93,
          refer_for_treatment: 0,
          no_result: 0.07
        }
      },
      imageSetSelection: {
        contextualTagWeights: {
          default: {
            normal: 1,
            abnormal: 0,
            indeterminate: 0,
            technical: 0
          }
        }
      }
    }
  },
  {
    key: 'highAbnormalities',
    label: 'High abnormalities',
    description: 'High chance of abnormalities in selected images',
    settings: {
      // A population with abnormal current rounds plausibly has a history of
      // them too, so past rounds find more as well
      episodes: {
        historicOutcomeWeights: {
          routine_recall: 0.78,
          refer_for_treatment: 0.15,
          no_result: 0.07
        }
      },
      imageSetSelection: {
        contextualTagWeights: {
          default: {
            normal: 0.5,
            abnormal: 0.35,
            indeterminate: 0.1,
            technical: 0.05
          }
        }
      }
    }
  },
  {
    key: 'highSymptoms',
    label: 'High symptoms',
    description: 'High chance of symptoms being present',
    settings: {
      medicalInformation: {
        probabilityOfSymptoms: 1
      }
    }
  },
  {
    key: 'imageIssues',
    label: 'Image issues',
    description:
      'High rates of extra images, technical repeats, incomplete and imperfect mammograms',
    settings: {
      medicalInformation: {
        probabilityOfMastectomy: 0.8
      },
      mammogram: {
        scenarioWeights: {
          standard: 0.1,
          extraImages: 0.25,
          technicalRepeat: 0.25,
          incomplete: 0.25,
          incompleteImperfect: 0.15
        },
        imperfectChanceForTechnicalOrIncomplete: 0.6,
        notesForReaderChanceWithoutImperfect: 0.2
      },
      imageSetSelection: {
        contextualTagWeights: {
          default: {
            normal: 0.3,
            abnormal: 0.2,
            indeterminate: 0.1,
            technical: 0.4
          }
        }
      }
    }
  },
  {
    key: 'highPriorMammograms',
    label: 'High prior mammograms',
    description: 'All participants have prior mammogram images to request',
    settings: {
      previousMammograms: {
        rate: 1
      }
    }
  },
  {
    divider: true,
    label: 'Reading backlog'
  },
  {
    key: 'emptyBacklog',
    label: 'Empty backlog',
    description: 'No cases left to read',
    settings: {
      reading: {
        backlogLimit: 0,
        backlogPartialReadRatio: 0.5
      }
    }
  },
  {
    key: 'smallBacklog',
    label: 'Small backlog',
    description: '20 cases to read, half already partially read',
    settings: {
      reading: {
        backlogLimit: 20,
        backlogPartialReadRatio: 0.5
      }
    }
  },
  {
    key: 'mediumBacklog',
    label: 'Medium backlog',
    description: '50 cases to read, half already partially read',
    settings: {
      reading: {
        backlogLimit: 50,
        backlogPartialReadRatio: 0.5
      }
    }
  }
]

const SEED_DATA_PROFILES = Object.fromEntries(
  SEED_DATA_PROFILE_DEFINITIONS.filter((definition) => !definition.divider).map(
    (profile) => {
      const profileSettings = profile.settings || {}

      return [
        profile.key,
        {
          key: profile.key,
          label: profile.label,
          description: profile.description,
          ...mergeDeep(SEED_DATA_PROFILE_DEFAULTS, profileSettings)
        }
      ]
    }
  )
)

const getFallbackSeedDataProfile = () => {
  return (
    SEED_DATA_PROFILES[DEFAULT_SEED_DATA_PROFILE] ||
    Object.values(SEED_DATA_PROFILES)[0] || {
      key: DEFAULT_SEED_DATA_PROFILE,
      label: 'Default',
      description: '',
      ...SEED_DATA_PROFILE_DEFAULTS
    }
  )
}

const getSeedDataProfile = (profileName = DEFAULT_SEED_DATA_PROFILE) => {
  return SEED_DATA_PROFILES[profileName] || getFallbackSeedDataProfile()
}

const cloneDeep = (value) => {
  if (value === undefined) {
    return undefined
  }

  return JSON.parse(JSON.stringify(value))
}

const getSeedDataProfileOptionsWithCustom = () => {
  return [
    ...getSeedDataProfileOptions(),
    {
      key: CUSTOM_SEED_DATA_PROFILE,
      label: 'Custom',
      description: 'Choose your own adventure'
    }
  ]
}

const createDefaultCustomProfile = (
  baseProfileKey = DEFAULT_SEED_DATA_PROFILE
) => {
  const baseProfile = getSeedDataProfile(baseProfileKey)
  const clonedBaseProfile = cloneDeep(baseProfile) || {
    ...SEED_DATA_PROFILE_DEFAULTS
  }

  return {
    ...clonedBaseProfile,
    key: CUSTOM_SEED_DATA_PROFILE,
    label: 'Custom',
    description: 'Choose your own adventure'
  }
}

const createSeedProfilesState = () => {
  return {
    selectedKey: DEFAULT_SEED_DATA_PROFILE,
    customBaseKey: DEFAULT_SEED_DATA_PROFILE,
    options: getSeedDataProfileOptionsWithCustom(),
    profiles: {
      ...cloneDeep(SEED_DATA_PROFILES),
      [CUSTOM_SEED_DATA_PROFILE]: createDefaultCustomProfile()
    }
  }
}

const ensureSeedProfilesState = (settings = {}) => {
  if (!isObject(settings.seedProfiles)) {
    settings.seedProfiles = createSeedProfilesState()
    return settings.seedProfiles
  }

  const state = settings.seedProfiles

  if (!state.selectedKey) {
    state.selectedKey = DEFAULT_SEED_DATA_PROFILE
  }

  if (!state.customBaseKey) {
    state.customBaseKey = DEFAULT_SEED_DATA_PROFILE
  }

  if (!Array.isArray(state.options) || state.options.length === 0) {
    state.options = getSeedDataProfileOptionsWithCustom()
  }

  if (!isObject(state.profiles)) {
    state.profiles = cloneDeep(SEED_DATA_PROFILES)
  }

  if (!isObject(state.profiles[CUSTOM_SEED_DATA_PROFILE])) {
    state.profiles[CUSTOM_SEED_DATA_PROFILE] = createDefaultCustomProfile(
      state.customBaseKey
    )
  }

  return state
}

const getSeedDataProfileFromState = (
  seedProfilesState,
  profileName = DEFAULT_SEED_DATA_PROFILE
) => {
  if (isObject(seedProfilesState?.profiles)) {
    const selectedProfile = seedProfilesState.profiles[profileName]
    if (selectedProfile) {
      return {
        ...selectedProfile,
        key: selectedProfile.key || profileName,
        label: selectedProfile.label || profileName
      }
    }
  }

  return getSeedDataProfile(profileName)
}

const getSeedDataProfileOptions = () => {
  return SEED_DATA_PROFILE_DEFINITIONS.map((definition) => {
    if (definition.divider) {
      return {
        divider: true,
        label: definition.label || '---'
      }
    }

    return {
      key: definition.key,
      label: definition.label,
      description: definition.description
    }
  })
}

module.exports = {
  SEED_DATA_PROFILES,
  SEED_DATA_PROFILE_DEFINITIONS,
  SEED_DATA_PROFILE_DEFAULTS,
  DEFAULT_SEED_DATA_PROFILE,
  CUSTOM_SEED_DATA_PROFILE,
  mergeDeep,
  createSeedProfilesState,
  ensureSeedProfilesState,
  getSeedDataProfileFromState,
  getSeedDataProfile,
  getSeedDataProfileOptions,
  getSeedDataProfileOptionsWithCustom
}
