## ADDED Requirements

### Requirement: Close tabs on one side
The system SHALL offer "Close tabs to the left" and "Close tabs to the right" when the user right-clicks a tab, closing that account's tabs on that side only; each closed tab SHALL be reopenable with Ctrl+Shift+T.

#### Scenario: Close to the right
- **WHEN** the user right-clicks the second of four tabs and chooses "Close tabs to the right"
- **THEN** the third and fourth tabs close, the first two stay, and other accounts are not affected
