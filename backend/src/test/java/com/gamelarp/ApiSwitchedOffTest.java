package com.gamelarp;

import org.springframework.test.context.TestPropertySource;

/** Guest reviews and messages, with every newer part switched off. */
@TestPropertySource(properties = "FEATURES=false")
class ApiSwitchedOffTest extends ApiTest {}
