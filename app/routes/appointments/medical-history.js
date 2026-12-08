// app/routes/appointments/medical-history.js
//
// Medical history: add, save, edit and delete per type, implants
// consent, and the appointment-cannot-proceed answer.

const {
  getShortName,
  saveTempParticipantToParticipant
} = require('../../lib/utils/participants')
const {
  saveTempAppointmentToAppointment
} = require('../../lib/utils/appointment-data')
const {
  updateAppointmentStatus
} = require('../../lib/utils/appointment-status')
const {
  getMissingMedicalHistorySides,
  getMissingOtherDetailsField,
  medicalHistoryFormToItem,
  medicalHistoryItemToForm
} = require('../../lib/utils/sided-medical-history')
const {
  isValidMedicalHistoryType,
  getMedicalHistoryType,
  getMedicalHistoryKeyFromSlug
} = require('../../lib/utils/medical-information')
const generateId = require('../../lib/utils/id-generator')
const {
  getReturnUrl,
  urlWithReferrer,
  modalBreakout
} = require('../../lib/utils/referrers')
const {
  OTHER_REASON,
  BILATERAL_MASTECTOMY,
  PERMANENT_EXCLUSION,
  getMastectomyImagingStep,
  tidyMastectomyImagingAnswers,
  isBilateralMastectomyWithoutImages,
  hasBilateralMastectomyWithoutImages,
  getBilateralMastectomySuccessMessage
} = require('../../lib/utils/mastectomy')

// Editing mastectomy or lumpectomy skips the breast cancer question, which is asked first when adding
const getFormPage = (dataKey, type) =>
  dataKey === 'mastectomyLumpectomy' ? `${type}-details` : type

module.exports = (router) => {
  // Select medical history type - choose which type to add
  router.post(
    '/clinics/:clinicId/appointments/:appointmentId/medical-information/medical-history/select',
    (req, res) => {
      const { clinicId, appointmentId } = req.params
      const data = req.session.data
      const typeSlug = data.medicalHistoryTypeSlug
      const referrerChain = req.query.referrerChain
      const scrollTo = req.query.scrollTo

      // Validate type
      if (!typeSlug || !isValidMedicalHistoryType(typeSlug)) {
        return res.redirect(
          urlWithReferrer(
            `/clinics/${clinicId}/appointments/${appointmentId}/medical-information/medical-history/type`,
            referrerChain,
            scrollTo
          )
        )
      }

      // Clear the type selection from session
      delete data.medicalHistoryTypeSlug

      // Redirect to add page for this type
      res.redirect(
        urlWithReferrer(
          `/clinics/${clinicId}/appointments/${appointmentId}/medical-information/medical-history/${typeSlug}/add`,
          referrerChain,
          scrollTo
        )
      )
    }
  )

  // Add new medical history item - clear temp data and redirect to form
  router.get(
    '/clinics/:clinicId/appointments/:appointmentId/medical-information/medical-history/:type/add',
    (req, res) => {
      const { clinicId, appointmentId, type } = req.params

      // Validate type
      if (!isValidMedicalHistoryType(type)) {
        return res.redirect(
          `/clinics/${clinicId}/appointments/${appointmentId}/review-medical-information`
        )
      }

      // Clear any existing temp medical history data
      delete req.session.data.appointment?.medicalHistoryTemp

      // Redirect to the form (assumes template exists at medical-information/medical-history/[type])
      res.redirect(
        urlWithReferrer(
          `/clinics/${clinicId}/appointments/${appointmentId}/medical-information/medical-history/${type}`,
          req.query.referrerChain,
          req.query.scrollTo
        )
      )
    }
  )

  // Mastectomy or lumpectomy: breast cancer has its own form, otherwise go on
  // to the mastectomy or lumpectomy questions
  router.post(
    '/clinics/:clinicId/appointments/:appointmentId/medical-information/medical-history/mastectomy-lumpectomy-breast-cancer-answer',
    (req, res) => {
      const { clinicId, appointmentId } = req.params
      const medicalHistoryTemp =
        req.session.data.appointment?.medicalHistoryTemp
      const surgeryForBreastCancer = medicalHistoryTemp?.surgeryForBreastCancer
      const historyUrl = `/clinics/${clinicId}/appointments/${appointmentId}/medical-information/medical-history`

      if (!surgeryForBreastCancer) {
        req.flash('error', {
          text: 'Select whether this surgery was for breast cancer',
          name: 'appointment[medicalHistoryTemp][surgeryForBreastCancer]',
          href: '#surgeryForBreastCancer'
        })
        return res.redirect(
          urlWithReferrer(
            `${historyUrl}/mastectomy-lumpectomy`,
            req.query.referrerChain,
            req.query.scrollTo
          )
        )
      }

      // Only used for branching, so it is not saved on the item
      delete medicalHistoryTemp.surgeryForBreastCancer

      const nextPage =
        surgeryForBreastCancer === 'Yes'
          ? 'breast-cancer/add'
          : 'mastectomy-lumpectomy-details'

      res.redirect(
        urlWithReferrer(
          `${historyUrl}/${nextPage}`,
          req.query.referrerChain,
          req.query.scrollTo
        )
      )
    }
  )

  // Save medical history item - handles both 'save' and 'save and add another'
  router.post(
    '/clinics/:clinicId/appointments/:appointmentId/medical-information/medical-history/:type/save',
    (req, res) => {
      const { clinicId, appointmentId, type } = req.params
      const data = req.session.data
      const action = req.body.action || 'save'
      const referrerChain = req.query.referrerChain
      const scrollTo = req.query.scrollTo

      // Validate type
      if (!isValidMedicalHistoryType(type)) {
        return res.redirect(
          `/clinics/${clinicId}/appointments/${appointmentId}/review-medical-information`
        )
      }

      const typeConfig = getMedicalHistoryType(type)
      // Convert slug to camelCase key for data storage
      const dataKey = getMedicalHistoryKeyFromSlug(type) || type

      const historyUrl = `/clinics/${clinicId}/appointments/${appointmentId}/medical-information/medical-history`

      if (data.appointment?.medicalHistoryTemp) {
        const formTemp = data.appointment.medicalHistoryTemp

        const errors = getMissingMedicalHistorySides(formTemp, dataKey).map(
          ({ sideField, text }) => ({
            text,
            name: `appointment[medicalHistoryTemp][${sideField}]`,
            href: `#${sideField}`
          })
        )

        if (dataKey === 'mastectomyLumpectomy') {
          if (!formTemp.procedures?.length) {
            errors.unshift({
              text: 'Select which procedures they have had',
              name: 'appointment[medicalHistoryTemp][procedures]',
              href: '#procedures'
            })
          }
          const missingDetailsField = getMissingOtherDetailsField(
            formTemp,
            dataKey
          )
          if (missingDetailsField) {
            errors.push({
              text: 'Enter details of the other procedure',
              name: `appointment[medicalHistoryTemp][${missingDetailsField}]`,
              href: '#other-procedure-details'
            })
          }
        }

        if (errors.length) {
          errors.forEach((error) => req.flash('error', error))
          return res.redirect(
            urlWithReferrer(
              `${historyUrl}/${getFormPage(dataKey, type)}`,
              referrerChain,
              scrollTo
            )
          )
        }

        // A mastectomy has a follow-up question on which breasts to image
        const imagingStep = getMastectomyImagingStep(formTemp)
        if (imagingStep) {
          if (imagingStep === 'missing') {
            req.flash('error', {
              text: 'Select whether any images need to be taken',
              name: 'appointment[medicalHistoryTemp][mastectomyImagingSide]',
              href: '#mastectomyImagingSide'
            })
          }
          return res.redirect(
            urlWithReferrer(
              `${historyUrl}/mastectomy-imaging`,
              referrerChain,
              scrollTo
            )
          )
        }

        data.appointment.medicalHistoryTemp =
          tidyMastectomyImagingAnswers(formTemp)
      }

      // Check if consent is needed for breast implants BEFORE processing the data
      if (dataKey === 'breastImplantsAugmentation') {
        const medicalHistoryTemp = medicalHistoryFormToItem(
          data.appointment?.medicalHistoryTemp,
          dataKey
        )
        const rightBreastProcedures =
          medicalHistoryTemp?.proceduresRightBreast || []
        const leftBreastProcedures =
          medicalHistoryTemp?.proceduresLeftBreast || []

        // Check if breast implants were selected in either breast
        const hasBreastImplants =
          rightBreastProcedures.includes('Breast implants') ||
          leftBreastProcedures.includes('Breast implants')

        // Check if implants have been removed
        const implantsRemoved =
          Array.isArray(medicalHistoryTemp?.implantsRemoved) &&
          medicalHistoryTemp.implantsRemoved.includes(
            'Implants have been removed'
          )

        // Check if consent was already given (editing existing item)
        const alreadyConsented = medicalHistoryTemp?.consentGiven

        // Only show consent page if:
        // - Breast implants are selected
        // - AND implants have NOT been removed
        // - AND consent has NOT already been given
        if (hasBreastImplants && !implantsRemoved && !alreadyConsented) {
          // Redirect to consent page immediately - we'll save the data after consent
          return res.redirect(
            urlWithReferrer(
              `/clinics/${clinicId}/appointments/${appointmentId}/medical-information/medical-history/consent`,
              referrerChain,
              scrollTo
            )
          )
        }
      }

      let isNewItem
      let endWithoutImages = false

      // Save temp medical history to array
      if (data.appointment?.medicalHistoryTemp) {
        // Initialize medicalInformation object if needed
        if (!data.appointment.medicalInformation) {
          data.appointment.medicalInformation = {}
        }

        // Initialize medicalHistory object if needed
        if (!data.appointment.medicalInformation.medicalHistory) {
          data.appointment.medicalInformation.medicalHistory = {}
        }

        // Initialize array for this type if needed
        if (!data.appointment.medicalInformation.medicalHistory[dataKey]) {
          data.appointment.medicalInformation.medicalHistory[dataKey] = []
        }

        const medicalHistoryTemp = medicalHistoryFormToItem(
          data.appointment.medicalHistoryTemp,
          dataKey
        )
        isNewItem = !medicalHistoryTemp.id

        // Create medical history item
        const medicalHistoryItem = {
          id: medicalHistoryTemp.id || generateId(),
          ...medicalHistoryTemp
        }

        // For new items, add the creation timestamp
        if (isNewItem) {
          medicalHistoryItem.dateAdded = new Date().toISOString()
          medicalHistoryItem.addedBy = data.currentUser.id
        }

        endWithoutImages =
          isBilateralMastectomyWithoutImages(medicalHistoryItem)

        // Update existing or add new
        const existingIndex =
          data.appointment.medicalInformation.medicalHistory[dataKey].findIndex(
            (item) => item.id === medicalHistoryItem.id
          )
        if (existingIndex !== -1) {
          data.appointment.medicalInformation.medicalHistory[dataKey][
            existingIndex
          ] = medicalHistoryItem
        } else {
          data.appointment.medicalInformation.medicalHistory[dataKey].push(
            medicalHistoryItem
          )
        }

        // Clear temp data
        delete data.appointment.medicalHistoryTemp
      }

      if (endWithoutImages) {
        saveTempAppointmentToAppointment(data)
        return res.redirect(
          urlWithReferrer(
            `${historyUrl}/bilateral-mastectomy-cannot-proceed`,
            referrerChain,
            scrollTo
          )
        )
      }

      let methodVerb = 'added'
      if (!isNewItem) {
        methodVerb = 'updated'
      }

      const itemAddedMessage = `${typeConfig.name} ${methodVerb}`
      req.flash('success', itemAddedMessage)

      // Redirect based on action
      if (action === 'save-and-add' && typeConfig.canHaveMultiple) {
        // Clear any existing temp medical history data for the new item
        delete data.appointment.medicalHistoryTemp

        // Redirect directly to the form instead of going through the add route
        res.redirect(
          urlWithReferrer(
            `/clinics/${clinicId}/appointments/${appointmentId}/medical-information/medical-history/${type}`,
            referrerChain,
            scrollTo
          )
        )
      } else {
        // Regular save - redirect back to medical information page
        const returnUrl = getReturnUrl(
          `/clinics/${clinicId}/appointments/${appointmentId}/review-medical-information`,
          referrerChain,
          scrollTo
        )
        res.redirect(modalBreakout(returnUrl))
      }
    }
  )

  router.post(
    '/clinics/:clinicId/appointments/:appointmentId/medical-information/medical-history/bilateral-mastectomy-cannot-proceed-answer',
    (req, res) => {
      const { clinicId, appointmentId } = req.params
      const data = req.session.data
      const participantName = getShortName(data.participant)

      if (
        data.appointment?.status !== 'in_progress' ||
        !hasBilateralMastectomyWithoutImages(
          data.appointment?.medicalInformation?.medicalHistory
        )
      ) {
        req.flash('error', {
          text: 'Confirm that no images are needed after a bilateral mastectomy before ending this appointment'
        })
        return res.redirect(modalBreakout(`/clinics/${clinicId}/`))
      }

      data.appointment.appointmentStopped = {
        stoppedReason: [OTHER_REASON],
        otherDetails: BILATERAL_MASTECTOMY,
        needsReschedule: PERMANENT_EXCLUSION
      }

      const participantAppointmentUrl = `/clinics/${clinicId}/appointments/${appointmentId}`
      saveTempAppointmentToAppointment(data)
      saveTempParticipantToParticipant(data)
      updateAppointmentStatus(data, appointmentId, 'attended_not_screened')

      const successMessage = getBilateralMastectomySuccessMessage(
        participantName,
        participantAppointmentUrl
      )
      req.flash('success', { wrapWithHeading: successMessage })

      res.redirect(modalBreakout(`/clinics/${clinicId}/`))
    }
  )

  // Edit existing medical history item
  router.get(
    '/clinics/:clinicId/appointments/:appointmentId/medical-information/medical-history/:type/edit/:itemId',
    (req, res) => {
      const { clinicId, appointmentId, type, itemId } = req.params
      const data = req.session.data

      // Validate type
      if (!isValidMedicalHistoryType(type)) {
        return res.redirect(
          `/clinics/${clinicId}/appointments/${appointmentId}/review-medical-information`
        )
      }

      // Convert slug to camelCase key for data lookup
      const dataKey = getMedicalHistoryKeyFromSlug(type) || type

      // Initialize medicalInformation if needed
      if (!data.appointment.medicalInformation) {
        data.appointment.medicalInformation = {}
      }

      // Find the medical history item using the correct data key
      const medicalHistoryItem =
        data.appointment.medicalInformation.medicalHistory?.[dataKey]?.find(
          (item) => item.id === itemId
        )

      if (medicalHistoryItem) {
        // Copy to temp for editing
        data.appointment.medicalHistoryTemp = medicalHistoryItemToForm(
          medicalHistoryItem,
          dataKey
        )
      } else {
        console.log(`Cannot find item ${itemId} in ${dataKey}`)
      }

      const formPage = getFormPage(dataKey, type)

      res.redirect(
        urlWithReferrer(
          `/clinics/${clinicId}/appointments/${appointmentId}/medical-information/medical-history/${formPage}`,
          req.query.referrerChain,
          req.query.scrollTo
        )
      )
    }
  )

  // Delete medical history item
  router.get(
    '/clinics/:clinicId/appointments/:appointmentId/medical-information/medical-history/:type/delete/:itemId',
    (req, res) => {
      const { clinicId, appointmentId, type, itemId } = req.params
      const data = req.session.data

      // Validate type
      if (!isValidMedicalHistoryType(type)) {
        return res.redirect(
          `/clinics/${clinicId}/appointments/${appointmentId}/review-medical-information`
        )
      }

      const typeConfig = getMedicalHistoryType(type)
      // Convert slug to camelCase key for data lookup
      const dataKey = getMedicalHistoryKeyFromSlug(type) || type

      // Remove item from array
      if (data.appointment?.medicalInformation?.medicalHistory?.[dataKey]) {
        data.appointment.medicalInformation.medicalHistory[dataKey] =
          data.appointment.medicalInformation.medicalHistory[dataKey].filter(
            (item) => item.id !== itemId
          )
      }

      req.flash('success', `${typeConfig.name} deleted`)

      const returnUrl = getReturnUrl(
        `/clinics/${clinicId}/appointments/${appointmentId}/review-medical-information`,
        req.query.referrerChain,
        req.query.scrollTo
      )
      res.redirect(modalBreakout(returnUrl))
    }
  )

  // Route handler for breast implants consent – appointment cannot proceed

  router.post(
    '/clinics/:clinicId/appointments/:appointmentId/medical-information/medical-history/appointment-cannot-proceed-answer',
    (req, res) => {
      const { clinicId, appointmentId } = req.params
      const data = req.session.data
      const participantName = getShortName(data.participant)

      const futureScreeningPlan =
        data.appointment?.cannotProceed?.futureScreeningPlan

      // Validate that an option was selected
      if (!futureScreeningPlan) {
        req.flash('error', {
          text: 'Select whether the participant plans to attend breast screening in future',
          name: 'appointment[cannotProceed][futureScreeningPlan]',
          href: '#futureScreeningPlan'
        })
        return res.redirect(
          `/clinics/${clinicId}/appointments/${appointmentId}/medical-information/medical-history/appointment-cannot-proceed`
        )
      }

      // Save the data
      saveTempAppointmentToAppointment(data)
      saveTempParticipantToParticipant(data)

      // Update appointment status to indicate cannot proceed
      updateAppointmentStatus(data, appointmentId, 'cancelled')

      // Set success message based on choice
      let successMessage
      if (futureScreeningPlan === 'contact-six-weeks') {
        successMessage = `${participantName} will be contacted in six weeks to rearrange their appointment`
      } else if (futureScreeningPlan === 'invite-next-routine') {
        successMessage = `${participantName} will be invited to their next routine appointment`
      } else if (futureScreeningPlan === 'opt-out') {
        successMessage = `An opt out request has been submitted for ${participantName}`
      }

      req.flash('success', successMessage)

      // Return to clinic page
      res.redirect(modalBreakout(`/clinics/${clinicId}`))
    }
  )

  // Handle breast implants consent form submission
  router.post(
    '/clinics/:clinicId/appointments/:appointmentId/medical-information/medical-history/consent-answer',
    (req, res) => {
      const { clinicId, appointmentId } = req.params
      const data = req.session.data
      const consentGiven =
        data.appointment?.medicalInformation?.implantedDevices?.consentGiven
      const referrerChain = req.query.referrerChain
      const scrollTo = req.query.scrollTo

      // Validate that an option was selected
      if (!consentGiven) {
        req.flash('error', {
          text: 'Select whether they have signed the consent form',
          name: 'appointment[medicalInformation][implantedDevices][consentGiven]',
          href: '#consentGiven'
        })
        return res.redirect(
          `/clinics/${clinicId}/appointments/${appointmentId}/medical-information/medical-history/consent`
        )
      }

      // Handle "Yes" - full consent given
      if (consentGiven === 'yes') {
        // Save the medical history data that was in temp
        if (data.appointment?.medicalHistoryTemp) {
          // Initialize medicalInformation object if needed
          if (!data.appointment.medicalInformation) {
            data.appointment.medicalInformation = {}
          }

          // Initialize medicalHistory object if needed
          if (!data.appointment.medicalInformation.medicalHistory) {
            data.appointment.medicalInformation.medicalHistory = {}
          }

          // Initialize array for breast implants if needed
          if (
            !data.appointment.medicalInformation.medicalHistory
              .breastImplantsAugmentation
          ) {
            data.appointment.medicalInformation.medicalHistory.breastImplantsAugmentation =
              []
          }

          const medicalHistoryTemp = medicalHistoryFormToItem(
            data.appointment.medicalHistoryTemp,
            'breastImplantsAugmentation'
          )
          const isNewItem = !medicalHistoryTemp.id

          // Create medical history item
          const medicalHistoryItem = {
            id: medicalHistoryTemp.id || generateId(),
            ...medicalHistoryTemp
          }

          // Add the creation timestamp if new
          if (isNewItem) {
            medicalHistoryItem.dateAdded = new Date().toISOString()
            medicalHistoryItem.addedBy = data.currentUser.id
          }

          // Add consent information
          medicalHistoryItem.consentGiven = 'yes'

          // Update existing or add new
          const existingIndex =
            data.appointment.medicalInformation.medicalHistory.breastImplantsAugmentation.findIndex(
              (item) => item.id === medicalHistoryItem.id
            )
          if (existingIndex !== -1) {
            data.appointment.medicalInformation.medicalHistory.breastImplantsAugmentation[
              existingIndex
            ] = medicalHistoryItem
          } else {
            data.appointment.medicalInformation.medicalHistory.breastImplantsAugmentation.push(
              medicalHistoryItem
            )
          }

          // Clear temp data
          delete data.appointment.medicalHistoryTemp
        }

        // Show combined success message
        req.flash('success', 'Breast implants added and consent recorded')

        // Continue to next step in the flow
        const returnUrl = getReturnUrl(
          `/clinics/${clinicId}/appointments/${appointmentId}/review-medical-information`,
          referrerChain,
          scrollTo
        )
        res.redirect(modalBreakout(returnUrl))
      }
      // Handle "No, but scan unaffected breast"
      else if (consentGiven.startsWith('no-continue-')) {
        const unaffectedBreast = consentGiven.replace('no-continue-', '')
        const affectedBreast = unaffectedBreast === 'left' ? 'right' : 'left'

        // Save the medical history data with partial consent
        if (data.appointment?.medicalHistoryTemp) {
          // Initialize medicalInformation object if needed
          if (!data.appointment.medicalInformation) {
            data.appointment.medicalInformation = {}
          }

          // Initialize medicalHistory object if needed
          if (!data.appointment.medicalInformation.medicalHistory) {
            data.appointment.medicalInformation.medicalHistory = {}
          }

          // Initialize array for breast implants if needed
          if (
            !data.appointment.medicalInformation.medicalHistory
              .breastImplantsAugmentation
          ) {
            data.appointment.medicalInformation.medicalHistory.breastImplantsAugmentation =
              []
          }

          const medicalHistoryTemp = medicalHistoryFormToItem(
            data.appointment.medicalHistoryTemp,
            'breastImplantsAugmentation'
          )
          const isNewItem = !medicalHistoryTemp.id

          // Create medical history item with partial consent noted
          const medicalHistoryItem = {
            id: medicalHistoryTemp.id || generateId(),
            ...medicalHistoryTemp,
            consentGiven: 'partial',
            partialConsent: {
              unaffectedBreast: unaffectedBreast,
              affectedBreast: affectedBreast
            }
          }

          // Add the creation timestamp if new
          if (isNewItem) {
            medicalHistoryItem.dateAdded = new Date().toISOString()
            medicalHistoryItem.addedBy = data.currentUser.id
          }

          // Update existing or add new
          const existingIndex =
            data.appointment.medicalInformation.medicalHistory.breastImplantsAugmentation.findIndex(
              (item) => item.id === medicalHistoryItem.id
            )
          if (existingIndex !== -1) {
            data.appointment.medicalInformation.medicalHistory.breastImplantsAugmentation[
              existingIndex
            ] = medicalHistoryItem
          } else {
            data.appointment.medicalInformation.medicalHistory.breastImplantsAugmentation.push(
              medicalHistoryItem
            )
          }

          // Clear temp data
          delete data.appointment.medicalHistoryTemp
        }

        // Set success message
        req.flash(
          'success',
          `Consent recorded as not given for ${affectedBreast} breast, but ${unaffectedBreast} breast to be scanned`
        )

        // Redirect back to medical history page
        const returnUrl = getReturnUrl(
          `/clinics/${clinicId}/appointments/${appointmentId}/review-medical-information`,
          referrerChain,
          scrollTo
        )
        res.redirect(modalBreakout(returnUrl))
      }
      // Handle "No, end appointment"
      else if (consentGiven === 'no') {
        // Don't save the medical history data - consent not given
        delete data.appointment.medicalHistoryTemp

        // Redirect to appointment cannot proceed page
        res.redirect(
          `/clinics/${clinicId}/appointments/${appointmentId}/medical-information/medical-history/appointment-cannot-proceed`
        )
      }
    }
  )
}
