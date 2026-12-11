Feature: City-based activity ranking
  As a user
  I want to provide a city or town name
  So that I can choose suitable activities for the coming week

  Rule: A resolved city returns a seven-day forecast with ranked activities
    Scenario: A city receives seven daily activity assessments
      Given the API is available
      When I request activity rankings for "London"
      Then the response identifies London
      And the response contains seven consecutive forecast dates
      And each date contains all four supported activities
      And every activity has a suitability score and reasoning

    Scenario: Activities are ordered by suitability for each day
      Given the API is available
      When I request activity rankings for "London"
      Then each day's activities are ranked from most to least suitable

  Rule: Partial city names return possible matches
    Scenario: A partial city name returns matching locations
      Given the API is available
      When I request activity rankings for "Lon"
      Then the response contains possible locations matching "Lon"

  Rule: Invalid or unknown locations have clear client errors
    Scenario: A missing city is rejected
      Given the API is available
      When I request activity rankings without a city
      Then the response is a bad request explaining that city is required

    Scenario: A blank city is rejected
      Given the API is available
      When I request activity rankings for a blank city
      Then the response is a bad request explaining that city is required

    Scenario: An unknown city is not found
      Given the API is available
      When I request activity rankings for an unknown city
      Then the response says that no matching city was found
