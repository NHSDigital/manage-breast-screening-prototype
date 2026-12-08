// app/assets/javascript/expandable-sections.js

const BREAST_FEATURES_SECTION_ID = 'breast-features'
const REVIEW_AT_IMAGING_STATUS = 'Review at imaging'

// Handle expandable sections with completion tracking
document.addEventListener('DOMContentLoaded', function () {
  // console.log('Expandable sections script loaded') // Debug log
  const sections = document.querySelectorAll('.js-expandable-section')
  const completedSections = new Set()
  const reviewAfterImagingField = document.querySelector(
    'input[name="appointment[workflowStatus][review-breast-features-after-imaging]"]'
  )

  function setReviewAfterImagingFlag(statusValue) {
    if (reviewAfterImagingField) {
      reviewAfterImagingField.value = statusValue
    }
  }

  // Status implied by the review-at-imaging workflow flag, if any
  function getReviewAfterImagingSectionStatus() {
    const flagValue = reviewAfterImagingField
      ? reviewAfterImagingField.value
      : ''

    if (flagValue === 'yes') {
      return REVIEW_AT_IMAGING_STATUS
    }
    if (flagValue === 'answered') {
      return 'Reviewed'
    }
    return null
  }

  function completeSectionAndContinue(
    section,
    index,
    forcedStatus,
    { save = true } = {}
  ) {
    // Mark current section as completed
    completedSections.add(index)

    const newStatus =
      forcedStatus || getNextStatus(getCurrentSectionStatus(section))
    updateSectionStatus(section, newStatus)
    if (save) {
      saveSectionReview(section)
    }

    // Close current section
    section.removeAttribute('open')

    // Find and open the next incomplete section after this one
    openNextIncompleteSection(index, sections, completedSections)

    // Update progress counter
    updateProgress(sections, completedSections)
  }

  sections.forEach(function (section, index) {
    const content = section.querySelector('.nhsuk-details__text')
    if (content) {
      // Divider between the content and the section's own buttons. Its
      // spacing is in _expandable-section.scss
      const hr = document.createElement('hr')
      hr.className =
        'nhsuk-section-break nhsuk-section-break--visible app-expandable-section__divider'

      // Create button container
      const buttonContainer = document.createElement('div')
      buttonContainer.className =
        'nhsuk-button-group app-expandable-section__actions'

      const sectionId = section.getAttribute('id')
      const isBreastFeaturesSection = sectionId === BREAST_FEATURES_SECTION_ID

      // Create button
      const button = document.createElement('button')
      button.className =
        'nhsuk-button nhsuk-button--secondary nhsuk-u-margin-bottom-1 js-save-and-next'
      button.type = 'button'
      button.setAttribute('data-section-index', index)

      // Set initial button text based on current status
      updateButtonText(section, button)

      buttonContainer.appendChild(button)

      if (isBreastFeaturesSection) {
        const reviewAfterImagingButton = document.createElement('button')
        reviewAfterImagingButton.className =
          'nhsuk-button nhsuk-button--secondary nhsuk-u-margin-bottom-1'
        reviewAfterImagingButton.type = 'button'
        reviewAfterImagingButton.textContent = 'Review at imaging'

        buttonContainer.appendChild(reviewAfterImagingButton)

        reviewAfterImagingButton.addEventListener('click', function () {
          setReviewAfterImagingFlag('yes')
          completeSectionAndContinue(section, index, REVIEW_AT_IMAGING_STATUS)
          updateButtonText(section, button)
        })
      }

      // Append HR first, then button container
      content.appendChild(hr)
      content.appendChild(buttonContainer)

      // Add click handler. Once a section is done the button reads "Next
      // section" and only moves on, so a section left to review at imaging
      // stays deferred
      button.addEventListener('click', function () {
        if (isDoneStatus(getCurrentSectionStatus(section))) {
          completeSectionAndContinue(
            section,
            index,
            getCurrentSectionStatus(section),
            { save: false }
          )
          return
        }

        if (isBreastFeaturesSection) {
          setReviewAfterImagingFlag('')
        }

        completeSectionAndContinue(section, index)

        // Update button text based on new status
        updateButtonText(section, button)
      })
    }
  })

  // Initialize progress
  updateProgress(sections, completedSections)

  // Handle "Complete all and authorise imaging" button
  const completeAllButtons = document.querySelectorAll(
    '.js-complete-all-sections'
  )
  completeAllButtons.forEach(function (button) {
    button.addEventListener('click', function (event) {
      // Mark all sections as completed
      sections.forEach(function (section, index) {
        const sectionId = section.getAttribute('id')
        const isBreastFeaturesSection = sectionId === BREAST_FEATURES_SECTION_ID

        // Add to completed set
        completedSections.add(index)

        // The breast features section keeps any review-at-imaging status
        // rather than being marked reviewed with the rest
        let newStatus = null
        if (isBreastFeaturesSection) {
          newStatus = getReviewAfterImagingSectionStatus()
        }
        if (!newStatus) {
          newStatus = getNextStatus(getCurrentSectionStatus(section))
        }

        updateSectionStatus(section, newStatus)

        // Close the section
        section.removeAttribute('open')
      })

      // Update progress counter
      updateProgress(sections, completedSections)

      // console.log('All sections marked as complete')
    })
  })
})

// Function to get current section status
function getCurrentSectionStatus(section) {
  const sectionId = section.getAttribute('id')
  let statusElement = null

  // Use the same strategies as updateSectionStatus to find the status element
  const parent = section.parentElement
  if (parent) {
    statusElement = parent.querySelector('.app-details__status .nhsuk-tag')
  }

  if (!statusElement && sectionId) {
    statusElement =
      document.querySelector(`[data-section="${sectionId}"] .nhsuk-tag`) ||
      document.querySelector(`#${sectionId}-status .nhsuk-tag`)
  }

  if (!statusElement) {
    let currentElement = section.previousElementSibling
    while (currentElement && !statusElement) {
      statusElement = currentElement.querySelector(
        '.app-details__status .nhsuk-tag'
      )

      if (!statusElement) {
        currentElement = currentElement.previousElementSibling
      }
    }
  }

  if (!statusElement) {
    let currentElement = section.nextElementSibling
    while (currentElement && !statusElement) {
      statusElement = currentElement.querySelector(
        '.app-details__status .nhsuk-tag'
      )

      if (!statusElement) {
        currentElement = currentElement.nextElementSibling
      }
    }
  }

  if (!statusElement) {
    const container =
      section.closest('.nhsuk-grid-column-two-thirds') ||
      section.closest('.nhsuk-grid-row') ||
      document.body

    const allStatusElements = container.querySelectorAll(
      '.app-details__status .nhsuk-tag'
    )

    const allSections = container.querySelectorAll('.js-expandable-section')
    const sectionIndex = Array.from(allSections).indexOf(section)

    if (allStatusElements[sectionIndex]) {
      statusElement = allStatusElements[sectionIndex]
    }
  }

  return statusElement ? statusElement.textContent.trim() : 'Incomplete'
}

// Work out the status a section moves to when marked as done
function getNextStatus(currentStatus) {
  if (currentStatus === 'To review' || currentStatus === 'Reviewed') {
    return 'Reviewed'
  }
  return 'Complete'
}

// Save a section's review on the appointment in the background, so whoever
// picks the appointment up sees it. Only the review medical information page
// has somewhere to save to. Clicks can land faster than the requests
// complete, so they go in a queue to arrive in order
let pendingReviewSave = Promise.resolve()

function saveSectionReview(section) {
  const container = section.closest('[data-medical-information-review-url]')
  if (!container) {
    return
  }

  const formData = new URLSearchParams()
  const sectionId = section.getAttribute('id')
  formData.append('_sectionId', sectionId)

  // Breast features can be left to review at imaging instead
  const reviewAfterImagingField = document.querySelector(
    'input[name="appointment[workflowStatus][review-breast-features-after-imaging]"]'
  )
  if (sectionId === BREAST_FEATURES_SECTION_ID && reviewAfterImagingField) {
    formData.append(reviewAfterImagingField.name, reviewAfterImagingField.value)
  }

  pendingReviewSave = pendingReviewSave
    .then(async () => {
      const response = await fetch(
        container.dataset.medicalInformationReviewUrl,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'X-Requested-With': 'XMLHttpRequest'
          },
          body: formData.toString()
        }
      )

      if (!response.ok) {
        throw new Error(`Saving section review failed (${response.status})`)
      }
    })
    .catch((error) => console.error(error))
}

// Whether a section has been dealt with: reviewed, completed or left to
// review at imaging
function isDoneStatus(status) {
  return (
    status === 'Reviewed' ||
    status === 'Complete' ||
    status === REVIEW_AT_IMAGING_STATUS
  )
}

// Function to update button text based on section status
function updateButtonText(section, button) {
  const currentStatus = getCurrentSectionStatus(section)

  if (isDoneStatus(currentStatus)) {
    button.textContent = 'Next section'
  } else {
    button.textContent = 'Mark as reviewed'
  }
}

// Function to find and open the next incomplete section after the current one
function openNextIncompleteSection(currentIndex, sections, completedSections) {
  // First, search from the section after the current one to the end
  for (let i = currentIndex + 1; i < sections.length; i++) {
    if (!completedSections.has(i)) {
      const nextIncompleteSection = sections[i]
      nextIncompleteSection.setAttribute('open', 'open')

      // Scroll to the section
      const nextSummary = nextIncompleteSection.querySelector(
        '.nhsuk-details__summary'
      )

      if (nextSummary) {
        nextSummary.scrollIntoView({ behavior: 'smooth', block: 'start' })
      } else {
        nextIncompleteSection.scrollIntoView({
          behavior: 'smooth',
          block: 'start'
        })
      }

      // console.log(`Opened next incomplete section: ${nextIncompleteSection.id}`)
      return // Exit once we've found and opened the next incomplete section
    }
  }

  // If no incomplete sections found after current one, loop back to the start
  for (let i = 0; i < currentIndex; i++) {
    if (!completedSections.has(i)) {
      const nextIncompleteSection = sections[i]
      nextIncompleteSection.setAttribute('open', 'open')

      // Scroll to the section
      const nextSummary = nextIncompleteSection.querySelector(
        '.nhsuk-details__summary'
      )

      if (nextSummary) {
        nextSummary.scrollIntoView({ behavior: 'smooth', block: 'start' })
      } else {
        nextIncompleteSection.scrollIntoView({
          behavior: 'smooth',
          block: 'start'
        })
      }

      // console.log(
      //   `Looped back to incomplete section: ${nextIncompleteSection.id}`
      // )

      return // Exit once we've found and opened the incomplete section
    }
  }
}

// Function to update section status
function updateSectionStatus(section, statusText) {
  const sectionId = section.getAttribute('id')
  let statusElement = null

  // Try different strategies to find the status element
  // Strategy 1: Look for status in parent/sibling elements
  const parent = section.parentElement
  if (parent) {
    statusElement = parent.querySelector('.app-details__status .nhsuk-tag')
  }

  // Strategy 2: Look for status element by section ID (if it follows a pattern)
  if (!statusElement && sectionId) {
    // Look for a status element that might be associated with this section
    statusElement =
      document.querySelector(`[data-section="${sectionId}"] .nhsuk-tag`) ||
      document.querySelector(`#${sectionId}-status .nhsuk-tag`)
  }

  // Strategy 3: Look for the closest status element before this section
  if (!statusElement) {
    let currentElement = section.previousElementSibling
    while (currentElement && !statusElement) {
      statusElement = currentElement.querySelector(
        '.app-details__status .nhsuk-tag'
      )

      if (!statusElement) {
        currentElement = currentElement.previousElementSibling
      }
    }
  }

  // Strategy 4: Look for the closest status element after this section
  if (!statusElement) {
    let currentElement = section.nextElementSibling
    while (currentElement && !statusElement) {
      statusElement = currentElement.querySelector(
        '.app-details__status .nhsuk-tag'
      )

      if (!statusElement) {
        currentElement = currentElement.nextElementSibling
      }
    }
  }

  // Strategy 5: Look for any status element in the same container as this section
  if (!statusElement) {
    const container =
      section.closest('.nhsuk-grid-column-two-thirds') ||
      section.closest('.nhsuk-grid-row') ||
      document.body

    const allStatusElements = container.querySelectorAll(
      '.app-details__status .nhsuk-tag'
    )

    // Try to match by index (assuming they're in the same order)
    const allSections = container.querySelectorAll('.js-expandable-section')
    const sectionIndex = Array.from(allSections).indexOf(section)

    if (allStatusElements[sectionIndex]) {
      statusElement = allStatusElements[sectionIndex]
    }
  }

  if (statusElement) {
    // console.log('Found status element:', statusElement)
    statusElement.textContent = statusText

    // Update the tag colour class based on status
    // Reset all status classes first
    statusElement.classList.remove(
      'nhsuk-tag--blue',
      'nhsuk-tag--green',
      'nhsuk-tag--yellow'
    )

    if (
      statusText === 'Complete' ||
      statusText === 'Reviewed' ||
      statusText === REVIEW_AT_IMAGING_STATUS
    ) {
      statusElement.classList.add('nhsuk-tag--green')
    } else if (statusText === 'Incomplete') {
      statusElement.classList.add('nhsuk-tag--blue')
    } else if (statusText === 'To review') {
      statusElement.classList.add('nhsuk-tag--yellow')
    }

    // console.log('Updated status to:', statusText)
  } else {
    console.error('Could not find status element for section:', sectionId)
  }
}

// Progress counter function
function updateProgress(sections, completedSections) {
  const totalSections = sections.length
  const completed = completedSections.size
  const inProgress = document.querySelectorAll(
    '.js-expandable-section[open]'
  ).length

  const remaining = totalSections - completed - inProgress

  // Update progress if elements exist
  const progressComplete = document.getElementById('progress-complete')
  const progressCurrent = document.getElementById('progress-current')
  const progressRemaining = document.getElementById('progress-remaining')

  if (progressComplete) progressComplete.textContent = completed
  if (progressCurrent) progressCurrent.textContent = inProgress
  if (progressRemaining) progressRemaining.textContent = remaining

  // console.log(
  //   `Progress: ${completed}/${totalSections} completed, ${inProgress} in progress`
  // )
}

// Expose function globally for use by expanded-state-tracker
window.updateSectionButtonText = function (sectionId) {
  const section = document.getElementById(sectionId)
  if (section) {
    const button = section.querySelector('.js-save-and-next')
    if (button) {
      updateButtonText(section, button)
    }
  }
}
