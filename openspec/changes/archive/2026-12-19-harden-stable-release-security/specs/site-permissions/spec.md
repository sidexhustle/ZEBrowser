## ADDED Requirements

### Requirement: Camera and microphone are separate permissions
The system SHALL ask for, remember and revoke camera and microphone separately for each account
and website. A request SHALL be allowed from a remembered answer only if every requested device was
allowed, and SHALL be denied if any requested device was denied; otherwise the user is asked.

#### Scenario: Microphone allowed
- **WHEN** the user allowed the microphone for a website and the website later asks for the camera
- **THEN** the user is asked again and the camera is not allowed automatically

#### Scenario: Remembered per device
- **WHEN** the microphone was allowed and the camera blocked with "Remember"
- **THEN** later microphone requests are allowed and camera requests are denied without asking
